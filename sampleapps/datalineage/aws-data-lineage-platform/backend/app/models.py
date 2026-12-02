from datetime import datetime
from typing import Optional
from pydantic import BaseModel


def table_pk(database: str, table: str) -> str:
    return f"TABLE#{database}.{table}"


def resolve_table_pk(table_name: str, default_db: str) -> str:
    """
    table_name may already be database-qualified (e.g. "lineagecheck.fruit",
    when SQL used a fully-qualified reference) or unqualified (e.g. "fruit").
    Handle both so we don't double-prefix into a mismatched key.
    """
    if "." in table_name:
        db, tbl = table_name.split(".", 1)
        return table_pk(db, tbl)
    return table_pk(default_db, table_name)


class ColumnDef(BaseModel):
    name: str
    type: str


class TableMetadata(BaseModel):
    database: str
    table: str
    columns: list[ColumnDef] = []
    location: Optional[str] = None
    owner: Optional[str] = None
    description: Optional[str] = None
    create_time: Optional[str] = None
    update_time: Optional[str] = None
    table_type: str = "TABLE"  # TABLE | VIEW


class SchemaVersion(BaseModel):
    database: str
    table: str
    timestamp: str
    old_columns: list[ColumnDef]
    new_columns: list[ColumnDef]
    added: list[str]
    removed: list[str]
    type_changed: list[str]
    user: Optional[str] = None
    reason: Optional[str] = None


class ChangeEvent(BaseModel):
    database: str
    table: str
    timestamp: str
    change_type: str  # CREATE_TABLE | DELETE_TABLE | RENAME_TABLE | ...
    detail: dict = {}
    user: Optional[str] = None


class LineageEdge(BaseModel):
    source: str          # e.g. "TABLE#db.orders"
    target: str          # e.g. "TABLE#db.sales_summary"
    relationship: str    # READS_FROM | WRITES_TO | DEPENDS_ON | CREATED_BY | UPDATED_BY
    query_id: Optional[str] = None
    columns: list[str] = []
    timestamp: str


class QueryRecord(BaseModel):
    query_id: str
    execution_time: Optional[str] = None
    database: Optional[str] = None
    output_location: Optional[str] = None
    query_text: str
    status: Optional[str] = None
    user: Optional[str] = None
