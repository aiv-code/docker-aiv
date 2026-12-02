from fastapi import APIRouter
from app.lineage.graph import impact_analysis

router = APIRouter()


@router.get("/impact/{database}/{table}")
def get_impact(database: str, table: str, max_depth: int = 5, as_of: str | None = None):
    """
    Full impact analysis: multi-hop upstream/downstream tables,
    dependent queries, dependent views, and affected columns.
    Contrast with /lineage, which returns only direct (one-hop) edges.

    Pass as_of as an ISO timestamp (e.g. from a /history entry) to see
    the graph's state at that point in time instead of right now.
    """
    return impact_analysis(database, table, max_depth=max_depth, as_of=as_of)
