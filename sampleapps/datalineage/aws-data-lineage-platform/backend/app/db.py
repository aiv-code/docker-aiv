"""
Single-table DynamoDB access layer.

Table design (PK / SK):
  TABLE#<db>.<table>        METADATA                 -> table metadata
  TABLE#<db>.<table>        SCHEMA#<iso-timestamp>    -> schema version snapshot
  TABLE#<db>.<table>        CHANGE#<iso-timestamp>    -> change event
  TABLE#<db>.<table>        DEPENDS_ON#<other-table>  -> lineage edge (this depends on other)
  TABLE#<db>.<table>        WRITTEN_BY#<job-or-query> -> provenance edge
  QUERY#<query-id>          METADATA                  -> athena query record
  S3OBJ#<bucket>/<key>      EVENT#<iso-timestamp>     -> s3 file event

GSI1 (inverted index, for "who depends on me" / reverse lookups):
  GSI1PK = the table this edge points AT (e.g. "TABLE#db.other_table")
  GSI1SK = PK of the row that depends on it (the dependent entity)

Note on scan_prefix(): listing "all tables" or "all queries" isn't a
single-partition access pattern in this design (there's no natural PK
to Query against), so those list endpoints use a filtered Scan. Fine
at MVP scale (hundreds/low-thousands of entities); if you outgrow it,
add a GSI2 with a constant partition key per entity type
(GSI2PK="TABLE", GSI2PK="QUERY") to turn these into Query calls.
"""
import os
import boto3
from boto3.dynamodb.conditions import Key, Attr
from app.config import LINEAGE_TABLE

_endpoint_url = os.environ.get("AWS_ENDPOINT_URL_DYNAMODB")  # set for local dynamodb-local only
_dynamodb = boto3.resource("dynamodb", endpoint_url=_endpoint_url) if _endpoint_url else boto3.resource("dynamodb")
_table = _dynamodb.Table(LINEAGE_TABLE)


def put_item(item: dict):
    _table.put_item(Item=item)


def get_item(pk: str, sk: str):
    resp = _table.get_item(Key={"PK": pk, "SK": sk})
    return resp.get("Item")


def query_by_pk(pk: str, sk_prefix: str = None, limit: int = 200):
    if sk_prefix:
        cond = Key("PK").eq(pk) & Key("SK").begins_with(sk_prefix)
    else:
        cond = Key("PK").eq(pk)
    resp = _table.query(KeyConditionExpression=cond, Limit=limit)
    return resp.get("Items", [])


def query_gsi1(gsi1pk: str, limit: int = 200):
    resp = _table.query(
        IndexName="GSI1",
        KeyConditionExpression=Key("GSI1PK").eq(gsi1pk),
        Limit=limit,
    )
    return resp.get("Items", [])


def scan_prefix(pk_prefix: str, sk_prefix: str = None, max_items: int = 2000):
    """Filtered Scan across the whole table. See module docstring note."""
    filter_expr = Attr("PK").begins_with(pk_prefix)
    if sk_prefix:
        filter_expr = filter_expr & Attr("SK").begins_with(sk_prefix)

    items = []
    kwargs = {"FilterExpression": filter_expr}
    while True:
        resp = _table.scan(**kwargs)
        items.extend(resp.get("Items", []))
        if "LastEvaluatedKey" not in resp or len(items) >= max_items:
            break
        kwargs["ExclusiveStartKey"] = resp["LastEvaluatedKey"]
    return items[:max_items]


def delete_item(pk: str, sk: str):
    _table.delete_item(Key={"PK": pk, "SK": sk})
