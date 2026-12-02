from datetime import datetime, timezone
from fastapi import APIRouter, HTTPException
from pydantic import BaseModel
from app.collectors.glue_collector import scan_database, list_databases
from app.collectors.athena_collector import process_query, process_recent_queries

router = APIRouter()


class ScanRequest(BaseModel):
    database: str


class ProcessQueryRequest(BaseModel):
    query_execution_id: str


class ProcessQueriesRequest(BaseModel):
    workgroup: str = "primary"
    max_results: int = 50


@router.post("/scan")
def trigger_scan(req: ScanRequest):
    results = scan_database(req.database)
    return {"database": req.database, "tables_synced": len(results)}


@router.post("/scan-all")
def scan_all():
    """Discovers every Glue database in the account and scans each one."""
    databases = list_databases()
    results = {}
    for db in databases:
        try:
            results[db] = len(scan_database(db))
        except Exception as e:
            results[db] = f"error: {e}"
    return {"databases_found": len(databases), "tables_synced_per_database": results}


@router.post("/refresh")
def refresh(req: ScanRequest):
    """Alias for /scan -- re-syncs a database's Glue Catalog metadata."""
    return trigger_scan(req)


@router.post("/process-query")
def trigger_process_query(req: ProcessQueryRequest):
    """
    Manually process lineage for one Athena query.

    In a real AWS deployment this runs automatically (EventBridge ->
    athena_event_handler Lambda) whenever a query succeeds. Running
    purely locally, nothing is listening for that event, so call this
    yourself with the Query Execution ID after running a query.

    Find the ID in: Athena console -> Query history -> click the query
    -> "Query ID" field (looks like a UUID).
    """
    try:
        return process_query(req.query_execution_id)
    except Exception as e:
        raise HTTPException(status_code=400, detail=str(e))


@router.post("/process-queries")
def trigger_process_recent_queries(req: ProcessQueriesRequest):
    """
    Bulk equivalent of /process-query: discovers recent Athena query
    executions in a workgroup (default 'primary') and processes all of
    them in one call -- no need to copy each Query ID out of the Athena
    console individually.
    """
    return process_recent_queries(req.workgroup, req.max_results)


@router.post("/refresh-all")
def refresh_all(workgroup: str = "primary", max_results: int = 50):
    """
    One call that does everything the dashboard's refresh button needs:
    incrementally scans every Glue database AND incrementally pulls
    recent Athena query lineage, then returns a summary of exactly what
    happened -- so a UI can show "3 tables updated, 1 new view, 5
    queries processed" instead of the raw per-table/per-query payload.
    """
    databases = list_databases()
    scan_summary = {}
    for db in databases:
        table_results = scan_database(db)
        scan_summary[db] = {
            "tables_scanned": len(table_results),
            "created": sum(1 for t in table_results if t.get("scan_result") == "created"),
            "updated": sum(1 for t in table_results if t.get("scan_result") == "updated"),
            "unchanged": sum(1 for t in table_results if t.get("scan_result") == "unchanged_skipped"),
            "errors": [t for t in table_results if "error" in t],
        }

    query_result = process_recent_queries(workgroup, max_results)

    return {
        "executed_at": datetime.now(timezone.utc).isoformat(),
        "databases_scanned": len(databases),
        "scan_summary": scan_summary,
        "query_summary": {
            "queries_found": query_result["queries_found"],
            "newly_processed": query_result["newly_processed"],
            "skipped_already_processed": query_result["skipped_already_processed"],
        },
    }
