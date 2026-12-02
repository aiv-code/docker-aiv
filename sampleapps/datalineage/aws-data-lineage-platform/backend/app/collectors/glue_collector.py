"""
Discovers Glue Catalog databases/tables, diffs against the last stored
schema snapshot, and writes: table metadata, a new schema version (if
changed), and change events.
"""
from datetime import datetime, timezone
import boto3
from app.db import put_item, get_item, query_by_pk
from app.models import table_pk, resolve_table_pk
from app.lineage.sql_parser import parse_lineage
from app.lineage.graph import add_edge

_glue = boto3.client("glue")


def list_databases() -> list[str]:
    paginator = _glue.get_paginator("get_databases")
    names = []
    for page in paginator.paginate():
        names.extend(db["Name"] for db in page["DatabaseList"])
    return names


def _columns_from_glue(storage_descriptor: dict) -> list[dict]:
    return [{"name": c["Name"], "type": c.get("Type", "unknown")}
            for c in storage_descriptor.get("Columns", [])]


def scan_database(database: str):
    paginator = _glue.get_paginator("get_tables")
    results = []
    for page in paginator.paginate(DatabaseName=database):
        for tbl in page["TableList"]:
            try:
                results.append(sync_table(database, tbl))
            except Exception as e:
                results.append({
                    "table": tbl.get("Name"),
                    "error": str(e),
                })
    return results


def _resolve_aws_owner(database: str, table_name: str, glue_table: dict) -> str:
    params = glue_table.get("Parameters") or {}
    glue_owner = (
        glue_table.get("Owner")
        or glue_table.get("OwnerUser")
        or params.get("owner")
        or params.get("Owner")
        or params.get("owner_name")
        or params.get("createdBy")
        or params.get("CreatedBy")
        or params.get("creator")
    )
    if glue_owner:
        return glue_owner

    try:
        from app.collectors.cloudtrail_collector import lookup_table_attribution
        events = lookup_table_attribution(database, table_name, max_results=5)
        for ev in events:
            username = ev.get("username") or ev.get("iam_user_name") or ev.get("session_name")
            if username and username.lower() not in ("athena.amazonaws.com", "glue.amazonaws.com"):
                return username
            arn = ev.get("arn")
            if arn:
                parts = arn.split("/")
                if len(parts) > 1 and parts[-1]:
                    return parts[-1]
    except Exception:
        pass

    try:
        sts = boto3.client("sts")
        identity = sts.get_caller_identity()
        arn = identity.get("Arn", "")
        if "/" in arn:
            res = arn.split("/")[-1]
        elif ":" in arn:
            res = arn.split(":")[-1]
        else:
            res = identity.get("UserId")
        if res and res.lower() not in ("root", "user"):
            return res
    except Exception:
        pass

    return "lineage-user"


def sync_table(database: str, glue_table: dict) -> dict:
    table_name = glue_table["Name"]
    pk = table_pk(database, table_name)
    now = datetime.now(timezone.utc).isoformat()

    sd = glue_table.get("StorageDescriptor", {})
    new_columns = _columns_from_glue(sd)
    is_view = bool(glue_table.get("ViewOriginalText"))
    glue_update_time = str(glue_table.get("UpdateTime"))
    params = glue_table.get("Parameters") or {}
    owner = _resolve_aws_owner(database, table_name, glue_table)
    location = sd.get("Location")

    existing = get_item(pk, "METADATA")

    # Incremental short-circuit: Glue's own UpdateTime plus the two other
    # fields we track changes for (location, owner) are our cheap signal
    # that NOTHING changed since the last scan. Skip the full diff/write
    # path entirely -- just bump last_scanned_at so freshness is still
    # visible to the dashboard, without re-writing metadata/schema/change
    # rows on every single scan.
    description = glue_table.get("Description")
    if (existing
            and existing.get("update_time") == glue_update_time
            and existing.get("location") == location
            and existing.get("owner") == owner
            and existing.get("description") == description):
        put_item({**existing, "last_scanned_at": now})
        return {**existing, "last_scanned_at": now, "scan_result": "unchanged_skipped"}

    metadata = {
        "PK": pk,
        "SK": "METADATA",
        "database": database,
        "table": table_name,
        "columns": new_columns,
        "location": location,
        "owner": owner,
        "description": glue_table.get("Description"),
        "create_time": str(glue_table.get("CreateTime")),
        "update_time": glue_update_time,
        "table_type": "VIEW" if is_view else "TABLE",
        "updated_at": now,
        "last_scanned_at": now,
    }

    put_item(metadata)

    if is_view:
        metadata["view_lineage_extracted"] = _sync_view_lineage(pk, database, glue_table)

    if existing is None:
        _write_change(pk, database, table_name, now, "CREATE_TABLE", {})
        _write_schema_version(pk, database, table_name, now, [], new_columns)
        metadata["scan_result"] = "created"
        return metadata

    old_columns = existing.get("columns", [])
    if old_columns != new_columns:
        old_names = {c["name"] for c in old_columns}
        new_names = {c["name"] for c in new_columns}
        added = sorted(new_names - old_names)
        removed = sorted(old_names - new_names)
        type_changed = sorted(
            c["name"] for c in new_columns
            if c["name"] in old_names
            and next(o["type"] for o in old_columns if o["name"] == c["name"]) != c["type"]
        )
        _write_schema_version(pk, database, table_name, now, old_columns, new_columns,
                               added, removed, type_changed)
        for col in added:
            _write_change(pk, database, table_name, now, "ADD_COLUMN", {"column": col})
        for col in removed:
            _write_change(pk, database, table_name, now, "REMOVE_COLUMN", {"column": col})
        for col in type_changed:
            _write_change(pk, database, table_name, now, "DATATYPE_CHANGED", {"column": col})

    if existing.get("location") != metadata["location"]:
        _write_change(pk, database, table_name, now, "LOCATION_CHANGED",
                       {"old": existing.get("location"), "new": metadata["location"]})
    if existing.get("owner") != metadata["owner"]:
        _write_change(pk, database, table_name, now, "OWNER_CHANGED",
                       {"old": existing.get("owner"), "new": metadata["owner"]})

    metadata["scan_result"] = "updated"
    return metadata


def _write_schema_version(pk, database, table, ts, old_cols, new_cols,
                           added=None, removed=None, type_changed=None):
    put_item({
        "PK": pk,
        "SK": f"SCHEMA#{ts}",
        "database": database,
        "table": table,
        "timestamp": ts,
        "old_columns": old_cols,
        "new_columns": new_cols,
        "added": added or [c["name"] for c in new_cols],
        "removed": removed or [],
        "type_changed": type_changed or [],
    })


def _write_change(pk, database, table, ts, change_type, detail):
    put_item({
        "PK": pk,
        "SK": f"CHANGE#{ts}#{change_type}",
        "database": database,
        "table": table,
        "timestamp": ts,
        "change_type": change_type,
        "detail": detail,
    })


def _extract_view_sql(glue_table: dict) -> str | None:
    """
    Athena/Presto views aren't stored as plain SQL in Glue -- they're
    stored as `/* Presto View: <base64-encoded-json> */`, where the
    JSON has an "originalSql" field. Decode that; fall back to treating
    the raw text as SQL for other engines (e.g. Spark/Hive views) that
    do store plain SQL.
    """
    import base64
    import json

    raw = glue_table.get("ViewExpandedText") or glue_table.get("ViewOriginalText")
    if not raw:
        return None

    marker = "/* Presto View: "
    if raw.startswith(marker) and raw.endswith(" */"):
        encoded = raw[len(marker):-3]
        try:
            decoded = base64.b64decode(encoded).decode("utf-8")
            payload = json.loads(decoded)
            return payload.get("originalSql")
        except Exception:
            return None

    return raw  # plain SQL (e.g. non-Presto view engines)


def _sync_view_lineage(view_pk: str, database: str, glue_table: dict) -> str:
    """
    Parses the view's defining SQL (decoded from Glue's storage format)
    and (re)writes lineage edges. Best-effort: some view SQL
    dialects/quirks may not parse cleanly, in which case lineage
    extraction is skipped for that view rather than failing the scan.
    Returns a short status string so callers/API responses can surface
    what happened instead of it failing silently.
    """
    view_sql = _extract_view_sql(glue_table)
    if not view_sql:
        return "no_view_sql_found"
    try:
        lineage = parse_lineage(view_sql)
    except Exception as e:
        return f"parse_failed: {e}"

    if not lineage["source_tables"]:
        return "parsed_but_no_source_tables_found"

    view_ts = str(glue_table.get("CreateTime") or glue_table.get("UpdateTime") or "")
    for src in lineage["source_tables"]:
        src_pk = resolve_table_pk(src, database)
        # Single edge only -- see the matching comment in athena_collector.py
        # for why a reverse WRITES_TO edge here would corrupt upstream(src).
        add_edge(view_pk, src_pk, "READS_FROM", columns=lineage["columns"], timestamp=view_ts)
    return f"ok: sources={lineage['source_tables']}"


def mark_table_deleted(database: str, table: str):
    pk = table_pk(database, table)
    now = datetime.now(timezone.utc).isoformat()
    _write_change(pk, database, table, now, "DELETE_TABLE", {})
