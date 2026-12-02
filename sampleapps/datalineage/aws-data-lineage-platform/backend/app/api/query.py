from fastapi import APIRouter, HTTPException
from app.db import get_item, scan_prefix
from app.lineage.graph import edges_by_query_id

router = APIRouter()


@router.get("/queries")
def list_queries(database: str | None = None):
    """All stored Athena query records, optionally filtered by database."""
    rows = scan_prefix("QUERY#", sk_prefix="METADATA")
    if database:
        rows = [r for r in rows if r.get("database") == database]
    return {"count": len(rows), "queries": rows}


@router.get("/query/{query_id}/lineage")
def get_query_lineage(query_id: str):
    """The specific graph edges this query produced -- which tables it
    read from / wrote to, with columns, as actually parsed from its SQL."""
    edges = edges_by_query_id(query_id)
    return {"query_id": query_id, "edges": edges}


@router.get("/query/{query_id}")
def get_query(query_id: str):
    item = get_item(f"QUERY#{query_id}", "METADATA")
    if not item:
        raise HTTPException(
            status_code=404,
            detail=(
                f"No stored record for query_id={query_id}. "
                "GET only reads what's already been processed -- it doesn't "
                "fetch from Athena. Call POST /process-query with this "
                "query_execution_id first, then retry this GET."
            ),
        )
    return item
