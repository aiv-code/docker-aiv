from fastapi import APIRouter
from app.db import scan_prefix

router = APIRouter()


@router.get("/overview")
def get_overview(limit_changes: int = 200):
    """
    Single call that returns everything a dashboard needs to render its
    initial state: every database, every table (with current metadata),
    every processed query, and a merged, timestamp-sorted feed of recent
    changes (schema versions + change events) across ALL tables.

    This is the "don't make me call 3-4 endpoints" endpoint. Per-table
    lineage detail (upstream/downstream/impact) is intentionally NOT
    included here -- that's still fetched on-demand via /impact/{db}/{table}
    when a user selects a specific table, since precomputing full graph
    traversals for every table on every page load doesn't scale.
    """
    table_rows = scan_prefix("TABLE#")  # metadata + schema + change rows, all tables
    tables = [r for r in table_rows if r.get("SK") == "METADATA"]
    for t in tables:
        if not t.get("owner") or str(t.get("owner")).lower() in ("user", "root", ""):
            from app.collectors.glue_collector import _resolve_aws_owner
            resolved = _resolve_aws_owner(t.get("database", ""), t.get("table", ""), {})
            t["owner"] = resolved if resolved and resolved.lower() != "root" else "lineage-user"
    databases = sorted({t["database"] for t in tables if "database" in t})

    events = [r for r in table_rows if r.get("SK", "").startswith(("SCHEMA#", "CHANGE#"))]
    events.sort(key=lambda r: r.get("timestamp", ""), reverse=True)
    events = events[:limit_changes]

    queries = scan_prefix("QUERY#", sk_prefix="METADATA")
    queries.sort(key=lambda r: r.get("execution_time") or r.get("stored_at", ""), reverse=True)

    return {
        "databases": databases,
        "tables": tables,
        "queries": queries,
        "recent_changes": events,
    }
