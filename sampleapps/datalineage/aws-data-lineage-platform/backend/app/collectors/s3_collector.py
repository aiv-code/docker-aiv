"""
Consumes S3 event notifications (ObjectCreated / ObjectRemoved) delivered
via EventBridge and records file-level lineage facts. Also used to link
a table's storage location back to the files that produced it.
"""
from datetime import datetime, timezone
from app.db import put_item


def handle_s3_event(event_detail: dict):
    """event_detail is the EventBridge 'detail' payload for an S3 event."""
    bucket = event_detail["bucket"]["name"]
    key = event_detail["object"]["key"]
    event_name = event_detail.get("reason") or event_detail.get("eventName", "ObjectCreated")
    size = event_detail["object"].get("size")
    etag = event_detail["object"].get("etag")
    version_id = event_detail["object"].get("version-id")
    now = datetime.now(timezone.utc).isoformat()

    pk = f"S3OBJ#{bucket}/{key}"
    put_item({
        "PK": pk,
        "SK": f"EVENT#{now}",
        "bucket": bucket,
        "key": key,
        "event_type": _classify(event_name),
        "size": size,
        "etag": etag,
        "version_id": version_id,
        "timestamp": now,
    })
    return pk


def _classify(event_name: str) -> str:
    name = event_name.lower()
    if "delete" in name or "removed" in name:
        return "DELETED_FILE"
    if "overwritten" in name:
        return "OVERWRITTEN_FILE"
    return "NEW_FILE"
