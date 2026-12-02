"""
Given an Athena QueryExecutionId (delivered via a CloudWatch/EventBridge
event), fetches the query text and status, stores the query record, runs
it through the SQL lineage parser, and writes graph edges.
"""
from datetime import datetime, timezone
import boto3
from app.db import put_item, get_item
from app.lineage.sql_parser import parse_lineage
from app.lineage.graph import add_edge
from app.models import table_pk, resolve_table_pk

_athena = boto3.client("athena")

_TERMINAL_STATUSES = {"SUCCEEDED", "FAILED", "CANCELLED"}


def process_query(query_execution_id: str):
    resp = _athena.get_query_execution(QueryExecutionId=query_execution_id)
    qe = resp["QueryExecution"]
    query_text = qe["Query"]
    status = qe["Status"]["State"]
    database = qe.get("QueryExecutionContext", {}).get("Database")
    output_location = qe.get("ResultConfiguration", {}).get("OutputLocation")
    exec_time = str(qe["Status"].get("SubmissionDateTime"))
    user = qe.get("WorkGroup")

    now = datetime.now(timezone.utc).isoformat()
    put_item({
        "PK": f"QUERY#{query_execution_id}",
        "SK": "METADATA",
        "query_id": query_execution_id,
        "execution_time": exec_time,
        "database": database,
        "output_location": output_location,
        "query_text": query_text,
        "status": status,
        "user": user,
        "stored_at": now,
    })

    if status != "SUCCEEDED":
        return {"query_id": query_execution_id, "status": status, "lineage": None}

    try:
        lineage = parse_lineage(query_text)
    except Exception as e:
        return {"query_id": query_execution_id, "status": status, "lineage": None, "parse_error": str(e)}

    db = database or "default"
    if lineage["target_table"]:
        target_pk = resolve_table_pk(lineage["target_table"], db)
        for src in lineage["source_tables"]:
            src_pk = resolve_table_pk(src, db)
            # One edge is enough: target READS_FROM source. GSI1 already
            # gives the reverse lookup (downstream(source) finds this row
            # via GSI1PK=source), so a second, reverse-direction WRITES_TO
            # edge is redundant -- and if written, it lands on the
            # source's own PK, which corrupts upstream(source) into
            # showing downstream consumers as if they were dependencies.
            add_edge(target_pk, src_pk, "READS_FROM", query_id=query_execution_id, columns=lineage["columns"], timestamp=exec_time)
    else:
        # Pure SELECT with no target table: the query depends on each
        # source table (not the other way around) -- QUERY --DEPENDS_ON--> TABLE.
        for src in lineage["source_tables"]:
            src_pk = resolve_table_pk(src, db)
            add_edge(f"QUERY#{query_execution_id}", src_pk, "DEPENDS_ON", query_id=query_execution_id, timestamp=exec_time)

    return {"query_id": query_execution_id, "status": status, "lineage": lineage}


def list_recent_query_executions(workgroup: str = "primary", max_results: int = 50) -> list[str]:
    resp = _athena.list_query_executions(WorkGroup=workgroup, MaxResults=max_results)
    return resp.get("QueryExecutionIds", [])


def process_recent_queries(workgroup: str = "primary", max_results: int = 50) -> dict:
    """
    Bulk equivalent of process_query -- discovers recent Athena query
    executions in a workgroup and processes each one, so you don't have
    to manually copy a Query ID out of the Athena console every time.

    Incremental: a query already stored with a terminal status
    (SUCCEEDED/FAILED/CANCELLED) is skipped entirely -- its result can't
    change, so there's no reason to re-fetch or re-parse it. Only new or
    still-in-flight (QUEUED/RUNNING) queries do real work.
    """
    ids = list_recent_query_executions(workgroup, max_results)
    results = {}
    skipped = 0
    for qid in ids:
        existing = get_item(f"QUERY#{qid}", "METADATA")
        if existing and existing.get("status") in _TERMINAL_STATUSES:
            skipped += 1
            results[qid] = {"status": existing["status"], "skipped": True}
            continue
        try:
            results[qid] = process_query(qid)
        except Exception as e:
            results[qid] = {"error": str(e)}
    return {
        "workgroup": workgroup,
        "queries_found": len(ids),
        "newly_processed": len(ids) - skipped,
        "skipped_already_processed": skipped,
        "results": results,
    }
