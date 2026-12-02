"""
Athena SQL lineage extraction using sqlglot.

This is a table/column *extraction* engine, not a full semantic lineage
resolver -- it identifies source tables, the target table (for
INSERT / CTAS / CREATE VIEW), and referenced columns from a single
statement. Good enough to build graph edges from Athena query history;
extend with sqlglot's optimizer/qualify passes for deeper column-level
resolution later.
"""
import sqlglot
from sqlglot import exp


def parse_lineage(sql: str, dialect: str = "presto") -> dict:
    """Athena SQL is Presto/Trino-compatible, so we parse with the
    'presto' dialect by default."""
    tree = sqlglot.parse_one(sql, read=dialect)

    source_tables: set[str] = set()
    for table in tree.find_all(exp.Table):
        name = f"{table.db}.{table.name}" if table.db else table.name
        source_tables.add(name)

    target_table = None
    query_type = tree.key  # 'select' | 'insert' | 'create' | ...

    if isinstance(tree, exp.Insert) and tree.this is not None:
        target = tree.this.find(exp.Table)
        if target:
            target_table = f"{target.db}.{target.name}" if target.db else target.name
            source_tables.discard(target_table)

    elif isinstance(tree, exp.Create):
        target = tree.this.find(exp.Table) if tree.this else None
        if target:
            target_table = f"{target.db}.{target.name}" if target.db else target.name
            source_tables.discard(target_table)
        if tree.args.get("kind", "").upper() == "VIEW":
            query_type = "create_view"
        elif tree.expression is not None:
            query_type = "ctas"

    columns = sorted({c.name for c in tree.find_all(exp.Column) if c.name})

    return {
        "query_type": query_type,
        "source_tables": sorted(source_tables),
        "target_table": target_table,
        "columns": columns,
    }
