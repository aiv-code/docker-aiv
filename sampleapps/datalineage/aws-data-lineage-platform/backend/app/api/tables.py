from fastapi import APIRouter, HTTPException
from app.db import get_item, scan_prefix
from app.models import table_pk

router = APIRouter()


@router.get("/databases")
def list_databases():
    """All databases that have at least one scanned table."""
    rows = scan_prefix("TABLE#", sk_prefix="METADATA")
    databases = sorted({r["database"] for r in rows if "database" in r})
    return {"databases": databases}


@router.get("/tables")
def list_all_tables():
    """All tracked tables across every database."""
    rows = scan_prefix("TABLE#", sk_prefix="METADATA")
    return {"count": len(rows), "tables": rows}


@router.get("/tables/{database}")
def list_tables_in_database(database: str):
    rows = scan_prefix(f"TABLE#{database}.", sk_prefix="METADATA")
    return {"database": database, "count": len(rows), "tables": rows}


@router.get("/tables/{database}/{table}")
def get_table(database: str, table: str):
    item = get_item(table_pk(database, table), "METADATA")
    if not item:
        raise HTTPException(status_code=404, detail="table not found")
    if not item.get("owner") or item.get("owner").lower() in ("user", "root", ""):
        from app.collectors.glue_collector import _resolve_aws_owner
        resolved = _resolve_aws_owner(database, table, {})
        item["owner"] = resolved if resolved and resolved.lower() != "root" else "lineage-user"
    return item
