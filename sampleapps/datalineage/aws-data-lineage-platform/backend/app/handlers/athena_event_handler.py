"""
Lambda entrypoint triggered by EventBridge rules for Athena query state
change events (source: aws.athena, detail-type: 'Athena Query State Change').
"""
from app.collectors.athena_collector import process_query


def handler(event, context):
    detail = event.get("detail", {})
    query_execution_id = detail.get("queryExecutionId")
    if not query_execution_id:
        return {"status": "ignored", "reason": "no queryExecutionId"}
    return process_query(query_execution_id)
