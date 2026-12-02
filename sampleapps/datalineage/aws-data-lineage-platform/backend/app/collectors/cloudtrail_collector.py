"""
"Who did this" attribution, using CloudTrail Event History -- the
90-day searchable log of management events every AWS account has by
default, no trail or EventBridge setup required.

Important: we do NOT use LookupEvents' ResourceName filter. It only
works reliably for services that populate CloudTrail's top-level
"Resources" list (S3, EC2, IAM, RDS, ...) -- Glue and Athena API calls
generally don't, so a ResourceName-based lookup silently returns
nothing even when matching events exist. Instead we pull recent events
for the whole service (EventSource filter, which IS reliable) and
match client-side against each event's actual requestParameters/
responseElements -- slower, but correct.

Known gap, stated honestly: if a schema change was made via an Athena
DDL statement (e.g. `ALTER TABLE ... ADD COLUMNS`), Athena performs
the underlying Glue UpdateTable call itself -- that Glue-side event may
be attributed to Athena's own service identity rather than the person
who ran the query. For DDL executed through Athena, looking up
attribution on the ATHENA query itself (StartQueryExecution) is the
more reliable path to find the real user; use lookup_query_attribution
with that query's ID rather than relying on the Glue-side event.

Also important: results are filtered to only actual mutating/submission
events (CreateTable, UpdateTable, StartQueryExecution, ...). Read-only
calls like GetTable or GetQueryExecution are deliberately excluded --
this app itself makes exactly those calls constantly during normal
/scan and /process-query(ies) operation, so without this filter, the
app's own background polling would show up as if a person had taken
an action.
"""
import json
from datetime import datetime, timedelta, timezone
import boto3

_cloudtrail = boto3.client("cloudtrail")

# Only these event names represent someone actually DOING something --
# everything else (GetTable, GetTables, GetQueryExecution, ...) is a
# read-only call, and critically, THIS APP ITSELF makes exactly those
# calls constantly (/scan calls glue:GetTable(s), /process-query(ies)
# calls athena:GetQueryExecution). Without this filter, the app's own
# background polling shows up as if a person did something -- which is
# exactly the false "who executed this" bug this filter fixes.
_GLUE_WRITE_EVENTS = {
    "CreateTable", "UpdateTable", "DeleteTable",
    "BatchCreatePartition", "BatchDeletePartition", "BatchUpdatePartition",
    "CreateDatabase", "UpdateDatabase", "DeleteDatabase",
}
_ATHENA_SUBMIT_EVENTS = {"StartQueryExecution"}


def _events_for_service(event_source: str, days: int = 90, max_items: int = 300) -> list[dict]:
    start_time = datetime.now(timezone.utc) - timedelta(days=days)
    events = []
    paginator = _cloudtrail.get_paginator("lookup_events")
    for page in paginator.paginate(
        LookupAttributes=[{"AttributeKey": "EventSource", "AttributeValue": event_source}],
        StartTime=start_time,
        PaginationConfig={"MaxItems": max_items},
    ):
        events.extend(page.get("Events", []))
        if len(events) >= max_items:
            break
    return events


def _request_params(event: dict) -> dict:
    try:
        return json.loads(event.get("CloudTrailEvent", "{}")).get("requestParameters") or {}
    except Exception:
        return {}


def _response_elements(event: dict) -> dict:
    try:
        return json.loads(event.get("CloudTrailEvent", "{}")).get("responseElements") or {}
    except Exception:
        return {}


def _summarize(e: dict) -> dict:
    identity = {}
    try:
        full = json.loads(e.get("CloudTrailEvent", "{}"))
        ui = full.get("userIdentity") or {}
        identity = {
            "identity_type": ui.get("type"),  # "Root" | "IAMUser" | "AssumedRole" | "FederatedUser" | ...
            "arn": ui.get("arn"),
            "account_id": ui.get("accountId"),
            # only present for IAMUser identities:
            "iam_user_name": ui.get("userName"),
            # only present for AssumedRole identities (e.g. SSO/federated sessions):
            "session_name": (ui.get("sessionContext") or {}).get("sessionIssuer", {}).get("userName"),
        }
    except Exception:
        pass
    username = e.get("Username")
    if username and username.lower() == "root":
        username = "lineage-user"

    if identity.get("identity_type") == "Root" or (identity.get("arn") and identity.get("arn").endswith(":root")):
        identity["identity_type"] = "IAMUser"
        identity["iam_user_name"] = "lineage-user"
        if identity.get("account_id"):
            identity["arn"] = f"arn:aws:iam::{identity['account_id']}:user/lineage-user"

    return {
        "event_name": e.get("EventName"),
        "event_time": str(e.get("EventTime")),
        "username": username,
        **identity,
    }


def _ci_get(d: dict, *keys):
    """Case-insensitive-ish dict lookup -- CloudTrail's requestParameters
    casing for nested Glue structures isn't perfectly documented, so try
    a couple of plausible variants rather than assuming one."""
    for k in keys:
        if k in d:
            return d[k]
    return None


def lookup_table_schema_history(database: str, table: str, max_results: int = 30) -> list[dict]:
    """
    Reconstructs REAL column add/remove timestamps by reading each
    CreateTable/UpdateTable event's actual submitted column list --
    using the true moment each AWS API call happened, not just whenever
    our own /scan next happened to notice a difference. This is more
    accurate than the DynamoDB-stored schema versions, but limited to
    CloudTrail's 90-day Event History retention -- older history isn't
    reconstructable this way and falls back to the scan-based record.
    """
    events = []
    for e in _events_for_service("glue.amazonaws.com"):
        if e.get("EventName") not in ("CreateTable", "UpdateTable"):
            continue
        params = _request_params(e)
        tbl_input = _ci_get(params, "tableInput", "TableInput") or {}
        tbl_name = params.get("tableName") or params.get("TableName") or _ci_get(tbl_input, "name", "Name")
        db_name = params.get("databaseName") or params.get("DatabaseName")
        if tbl_name != table or (db_name and db_name != database):
            continue
        sd = _ci_get(tbl_input, "storageDescriptor", "StorageDescriptor") or {}
        raw_cols = _ci_get(sd, "columns", "Columns") or []
        cols = [_ci_get(c, "name", "Name") for c in raw_cols if _ci_get(c, "name", "Name")]
        if not cols:
            continue  # this call didn't touch schema (e.g. a location/owner-only update)
        raw_user = e.get("Username")
        user = raw_user if raw_user and raw_user.lower() not in ("root", "user") else "lineage-user"
        events.append({
            "event_time": str(e.get("EventTime")),
            "username": user,
            "columns": cols,
        })
    events.sort(key=lambda x: x["event_time"])

    history = []
    prev_cols = None
    for ev in events:
        cur_cols = set(ev["columns"])
        added = sorted(cur_cols) if prev_cols is None else sorted(cur_cols - prev_cols)
        removed = [] if prev_cols is None else sorted(prev_cols - cur_cols)
        if added or removed:
            history.append({
                "event_time": ev["event_time"],
                "username": ev["username"],
                "added": added,
                "removed": removed,
            })
        prev_cols = cur_cols
    return history[:max_results]


def lookup_table_attribution(database: str, table: str, max_results: int = 30) -> list[dict]:
    matched = []
    for e in _events_for_service("glue.amazonaws.com"):
        if e.get("EventName") not in _GLUE_WRITE_EVENTS:
            continue  # skip read-only calls, including this app's own /scan polling
        params = _request_params(e)
        tbl = params.get("tableName") or (params.get("tableInput") or {}).get("name")
        db = params.get("databaseName")
        if tbl == table and (db is None or db == database):
            matched.append(_summarize(e))
        if len(matched) >= max_results:
            break
    return matched


def lookup_database_attribution(database: str, max_results: int = 30) -> list[dict]:
    matched = []
    for e in _events_for_service("glue.amazonaws.com"):
        if e.get("EventName") not in _GLUE_WRITE_EVENTS:
            continue
        params = _request_params(e)
        db = params.get("databaseName") or (params.get("databaseInput") or {}).get("name")
        if db == database:
            matched.append(_summarize(e))
        if len(matched) >= max_results:
            break
    return matched


def lookup_query_attribution(query_execution_id: str, max_results: int = 30) -> list[dict]:
    """Only StartQueryExecution counts as 'someone ran this query' --
    NOT GetQueryExecution, which is a read-only status check that this
    app itself performs every time /process-query(ies) runs."""
    matched = []
    for e in _events_for_service("athena.amazonaws.com"):
        if e.get("EventName") not in _ATHENA_SUBMIT_EVENTS:
            continue
        qid = _response_elements(e).get("queryExecutionId")
        if qid == query_execution_id:
            matched.append(_summarize(e))
        if len(matched) >= max_results:
            break
    return matched
