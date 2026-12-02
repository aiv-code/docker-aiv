"""
Idempotently creates the DynamoDB table (+ GSI1) if it doesn't exist yet.
Run automatically on container startup for local dev (DynamoDB Local
starts empty every time since it's in-memory) so nobody has to manually
create the table via CLI/console. Real AWS deployments create this via
Terraform instead -- this script is a no-op harmless convenience there
too (it'll just confirm the table already exists and exit).
"""
import os
import time
import boto3
from botocore.exceptions import ClientError

TABLE_NAME = os.environ.get("LINEAGE_TABLE", "lineage-metadata")
ENDPOINT_URL = os.environ.get("AWS_ENDPOINT_URL_DYNAMODB")  # only set for local dev

client = boto3.client("dynamodb", endpoint_url=ENDPOINT_URL) if ENDPOINT_URL else boto3.client("dynamodb")


def wait_for_dynamodb(max_attempts=20, delay=2):
    for attempt in range(max_attempts):
        try:
            client.list_tables()
            return
        except Exception as e:
            print(f"[ensure_table] DynamoDB not reachable yet ({e}), retrying...")
            time.sleep(delay)
    raise RuntimeError("DynamoDB endpoint never became reachable")


def ensure_table():
    wait_for_dynamodb()
    try:
        client.describe_table(TableName=TABLE_NAME)
        print(f"[ensure_table] '{TABLE_NAME}' already exists, skipping.")
        return
    except ClientError as e:
        if e.response["Error"]["Code"] != "ResourceNotFoundException":
            raise

    print(f"[ensure_table] Creating table '{TABLE_NAME}'...")
    client.create_table(
        TableName=TABLE_NAME,
        AttributeDefinitions=[
            {"AttributeName": "PK", "AttributeType": "S"},
            {"AttributeName": "SK", "AttributeType": "S"},
            {"AttributeName": "GSI1PK", "AttributeType": "S"},
            {"AttributeName": "GSI1SK", "AttributeType": "S"},
        ],
        KeySchema=[
            {"AttributeName": "PK", "KeyType": "HASH"},
            {"AttributeName": "SK", "KeyType": "RANGE"},
        ],
        GlobalSecondaryIndexes=[
            {
                "IndexName": "GSI1",
                "KeySchema": [
                    {"AttributeName": "GSI1PK", "KeyType": "HASH"},
                    {"AttributeName": "GSI1SK", "KeyType": "RANGE"},
                ],
                "Projection": {"ProjectionType": "ALL"},
            }
        ],
        BillingMode="PAY_PER_REQUEST",
    )

    # Wait for it to become active (fast for DynamoDB Local, but real AWS
    # calls to this script would need this too).
    for _ in range(30):
        desc = client.describe_table(TableName=TABLE_NAME)
        if desc["Table"]["TableStatus"] == "ACTIVE":
            print(f"[ensure_table] '{TABLE_NAME}' is ACTIVE.")
            return
        time.sleep(1)
    print(f"[ensure_table] Warning: table not confirmed ACTIVE after 30s.")


if __name__ == "__main__":
    ensure_table()
