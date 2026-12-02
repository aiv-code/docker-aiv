from fastapi import APIRouter
from app.lineage.graph import upstream, downstream
from app.models import table_pk

router = APIRouter()


@router.get("/lineage/{database}/{table}")
def get_lineage(database: str, table: str):
    pk = table_pk(database, table)
    return {
        "table": f"{database}.{table}",
        "upstream": upstream(pk),
        "downstream": downstream(pk),
    }
