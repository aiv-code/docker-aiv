"""
Graph write/read helpers built on top of the single-table DynamoDB design.

Each logical relationship is written as exactly ONE edge row:
  "A --READS_FROM--> B" means A depends on / reads from B.
That single row also gets a GSI1 entry (GSI1PK=B, GSI1SK=A), which is
what makes "who reads from B" (downstream(B)) a single indexed Query
without needing a second, reverse-direction edge. Do NOT add a second
edge in the opposite direction when writing lineage -- it would land on
B's own partition and corrupt upstream(B) into showing B's *consumers*
as if they were B's *dependencies*.
"""
from datetime import datetime, timezone
from app.db import put_item, get_item, query_by_pk, query_gsi1
from app.models import table_pk


def add_edge(source_pk: str, target_pk: str, relationship: str, query_id: str = None, columns=None, timestamp: str = None):
    """Writes 'source_pk --relationship--> target_pk' (source depends on
    target). Uses the query/view's historical timestamp if provided."""
    now = timestamp or datetime.now(timezone.utc).isoformat()
    item = {
        "PK": source_pk,
        "SK": f"{relationship}#{target_pk}",
        "GSI1PK": target_pk,
        "GSI1SK": source_pk,
        "relationship": relationship,
        "target": target_pk,
        "source": source_pk,
        "query_id": query_id,
        "columns": columns or [],
        "timestamp": now,
    }
    put_item(item)


def _is_before_or_at(row_ts: str, as_of_ts: str) -> bool:
    if not as_of_ts:
        return True
    if not row_ts:
        return True
    try:
        from dateutil import parser
        return parser.parse(str(row_ts)) <= parser.parse(str(as_of_ts))
    except Exception:
        return str(row_ts) <= str(as_of_ts)


def upstream(entity_pk: str, relationship_prefix: str = "", as_of: str = None) -> list[dict]:
    """One hop: entities that entity_pk directly depends on / reads from.
    If as_of is given (ISO timestamp), only edges created at or before
    that time are included -- lets a caller reconstruct "what did the
    graph look like as of this point" for the dashboard timeline."""
    rows = query_by_pk(entity_pk, sk_prefix=relationship_prefix)
    rows = [r for r in rows if "target" in r]
    if as_of:
        rows = [r for r in rows if _is_before_or_at(r.get("timestamp"), as_of)]
    return rows


def downstream(entity_pk: str, as_of: str = None) -> list[dict]:
    """One hop: entities that directly depend on / read from entity_pk.
    See upstream() for as_of semantics."""
    rows = query_gsi1(entity_pk)
    if as_of:
        rows = [r for r in rows if _is_before_or_at(r.get("timestamp"), as_of)]
    return rows


def upstream_transitive(entity_pk: str, max_depth: int = 5, as_of: str = None) -> list[dict]:
    """Multi-hop upstream traversal, breadth-first, depth-bounded."""
    visited = {entity_pk}
    frontier = [entity_pk]
    result = []
    depth = 0
    while frontier and depth < max_depth:
        depth += 1
        next_frontier = []
        for node in frontier:
            for edge in upstream(node, as_of=as_of):
                target = edge["target"]
                if target not in visited:
                    visited.add(target)
                    result.append({**edge, "depth": depth})
                    next_frontier.append(target)
        frontier = next_frontier
    return result


def downstream_transitive(entity_pk: str, max_depth: int = 5, as_of: str = None) -> list[dict]:
    """Multi-hop downstream traversal, breadth-first, depth-bounded."""
    visited = {entity_pk}
    frontier = [entity_pk]
    result = []
    depth = 0
    while frontier and depth < max_depth:
        depth += 1
        next_frontier = []
        for node in frontier:
            for edge in downstream(node, as_of=as_of):
                source = edge["source"]
                if source not in visited:
                    visited.add(source)
                    result.append({**edge, "depth": depth})
                    next_frontier.append(source)
        frontier = next_frontier
    return result


def edges_by_query_id(query_id: str) -> list[dict]:
    """All graph edges that a specific query produced (its lineage
    contribution), for the query detail panel."""
    from app.db import scan_prefix
    rows = scan_prefix("TABLE#")
    return [r for r in rows if r.get("query_id") == query_id and "relationship" in r]


def impact_analysis(database: str, table: str, max_depth: int = 5, as_of: str = None) -> dict:
    """
    Full impact analysis: multi-hop upstream/downstream, plus dependent
    queries, dependent views, and affected columns -- pulled from the
    downstream edges' metadata rather than just listing table names.
    Pass as_of (ISO timestamp) to reconstruct the graph's state at a
    point in time instead of "right now".
    """
    pk = table_pk(database, table)
    up = upstream_transitive(pk, max_depth, as_of=as_of)
    down = downstream_transitive(pk, max_depth, as_of=as_of)

    dependent_queries = []
    seen_qids = set()
    for e in down:
        qid = e.get("query_id")
        if qid and qid not in seen_qids:
            seen_qids.add(qid)
            q_meta = get_item(f"QUERY#{qid}", "METADATA")
            exec_time = (q_meta and q_meta.get("execution_time")) or e.get("timestamp")
            dependent_queries.append({
                "query_id": qid,
                "execution_time": exec_time,
                "user": (q_meta and q_meta.get("user")) or "lineage-user",
            })
    dependent_queries.sort(key=lambda x: str(x.get("execution_time") or ""), reverse=True)

    affected_columns = sorted({c for e in down for c in e.get("columns", [])})

    dependent_views = []
    for e in down:
        dep_pk = e["source"]
        if dep_pk.startswith("TABLE#"):
            meta = get_item(dep_pk, "METADATA")
            if meta and meta.get("table_type") == "VIEW":
                dependent_views.append(dep_pk.replace("TABLE#", "", 1))

    return {
        "table": f"{database}.{table}",
        "max_depth_searched": max_depth,
        "as_of": as_of,
        "upstream": sorted({e["target"] for e in up}),
        "downstream": sorted({e["source"] for e in down}),
        "dependent_queries": dependent_queries,
        "dependent_views": sorted(set(dependent_views)),
        "dependent_glue_jobs": [],  # not tracked yet -- no Glue Jobs collector implemented
        "affected_columns": affected_columns,
    }
