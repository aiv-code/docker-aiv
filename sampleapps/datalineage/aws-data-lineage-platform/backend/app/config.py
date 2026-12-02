import os

LINEAGE_TABLE = os.environ.get("LINEAGE_TABLE", "lineage-metadata")
SCHEMA_HISTORY_BUCKET = os.environ.get("SCHEMA_HISTORY_BUCKET", "lineage-schema-history")
AUDIT_LOG_BUCKET = os.environ.get("AUDIT_LOG_BUCKET", "lineage-audit-logs")
AWS_REGION = os.environ.get("AWS_REGION", "us-east-1")
