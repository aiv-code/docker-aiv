from fastapi import APIRouter, HTTPException
from botocore.exceptions import ClientError
from app.collectors.cloudtrail_collector import (
    lookup_table_attribution,
    lookup_database_attribution,
    lookup_query_attribution,
    lookup_table_schema_history,
)

router = APIRouter()


def _handle(fn, *args):
    try:
        return fn(*args)
    except ClientError as e:
        code = e.response.get("Error", {}).get("Code", "")
        if code in ("AccessDenied", "AccessDeniedException", "UnauthorizedOperation"):
            raise HTTPException(
                status_code=403,
                detail=(
                    "Your AWS credentials don't have cloudtrail:LookupEvents "
                    "permission. Add it via docs/minimal-iam-policy.json and "
                    "re-attach the policy to your IAM user."
                ),
            )
        raise HTTPException(status_code=502, detail=f"CloudTrail lookup failed: {code}: {e}")
    except Exception as e:
        raise HTTPException(status_code=502, detail=f"CloudTrail lookup failed: {e}")


@router.get("/attribution/table/{database}/{table}")
def get_table_attribution(database: str, table: str):
    """Who created/updated/deleted this Glue table, per CloudTrail Event
    History (last 90 days). Note: if the change came from an Athena DDL
    statement (ALTER TABLE...), check /attribution/query/{id} on that
    query instead -- see cloudtrail_collector module docstring."""
    events = _handle(lookup_table_attribution, database, table)
    return {"database": database, "table": table, "events": events}


@router.get("/attribution/table/{database}/{table}/schema-history")
def get_table_schema_history_from_cloudtrail(database: str, table: str):
    """
    More accurate than /schema/{db}/{table}: reconstructs column
    add/remove events from the REAL CloudTrail timestamp of each
    CreateTable/UpdateTable call, rather than whenever this app's own
    /scan happened to next notice a difference. Limited to CloudTrail's
    90-day retention -- returns an empty list beyond that window.
    """
    history = _handle(lookup_table_schema_history, database, table)
    return {"database": database, "table": table, "history": history}


@router.get("/attribution/database/{database}")
def get_database_attribution(database: str):
    events = _handle(lookup_database_attribution, database)
    return {"database": database, "events": events}


@router.get("/attribution/query/{query_id}")
def get_query_attribution(query_id: str):
    events = _handle(lookup_query_attribution, query_id)
    return {"query_id": query_id, "events": events}
