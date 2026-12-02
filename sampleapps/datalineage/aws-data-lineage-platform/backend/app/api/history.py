from fastapi import APIRouter
from app.db import query_by_pk
from app.models import table_pk

router = APIRouter()


@router.get("/history/{database}/{table}")
def timeline(database: str, table: str):
    """Merged timeline: schema changes + change events for a table."""
    rows = query_by_pk(table_pk(database, table))
    events = [r for r in rows if r["SK"].startswith(("SCHEMA#", "CHANGE#"))]
    events.sort(key=lambda r: r.get("timestamp", ""))
    return {"database": database, "table": table, "timeline": events}
