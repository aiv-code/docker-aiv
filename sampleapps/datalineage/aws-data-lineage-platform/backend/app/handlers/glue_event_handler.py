"""
Lambda entrypoint triggered by EventBridge rules for Glue Data Catalog
events (CreateTable/UpdateTable/DeleteTable/CreateDatabase, etc. via
CloudTrail). Re-syncs the affected table so schema diffing/versioning
runs on every change instead of only on manual /scan calls.
"""
from app.collectors.glue_collector import sync_table, mark_table_deleted
import boto3

_glue = boto3.client("glue")


def handler(event, context):
    detail = event.get("detail", {})
    event_name = detail.get("eventName", "")
    request_params = detail.get("requestParameters", {})
    database = request_params.get("databaseName")
    table_name = request_params.get("tableName") or request_params.get("tableInput", {}).get("name")

    if not database:
        return {"status": "ignored", "reason": "no database in event"}

    if event_name == "DeleteTable" and table_name:
        mark_table_deleted(database, table_name)
        return {"status": "deleted", "database": database, "table": table_name}

    if table_name:
        glue_table = _glue.get_table(DatabaseName=database, Name=table_name)["Table"]
        sync_table(database, glue_table)
        return {"status": "synced", "database": database, "table": table_name}

    return {"status": "ignored", "reason": f"unhandled event {event_name}"}
