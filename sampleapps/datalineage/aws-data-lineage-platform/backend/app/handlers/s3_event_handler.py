"""Lambda entrypoint triggered by EventBridge rules for S3 object events."""
from app.collectors.s3_collector import handle_s3_event


def handler(event, context):
    detail = event.get("detail", {})
    pk = handle_s3_event(detail)
    return {"status": "recorded", "entity": pk}
