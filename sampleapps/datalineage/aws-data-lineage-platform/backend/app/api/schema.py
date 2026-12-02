from fastapi import APIRouter
from app.db import query_by_pk
from app.models import table_pk

router = APIRouter()


@router.get("/schema/{database}/{table}")
def schema_history(database: str, table: str):
    rows = query_by_pk(table_pk(database, table), sk_prefix="SCHEMA#")
    return {"database": database, "table": table, "versions": rows}
