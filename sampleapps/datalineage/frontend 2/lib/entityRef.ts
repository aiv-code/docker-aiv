import { Selection } from "../components/Sidebar";

export interface QueryMeta {
  query_id: string;
  database?: string;
  status?: string;
  execution_time?: string;
  query_text?: string;
}

export interface QuerySummary {
  action: string;      // "CTAS" | "VIEW" | "INSERT" | "SELECT" | "CREATE" | "QUERY"
  target: string;      // e.g. "view_name" or "fruit" or "04c246fc"
  fullLabel: string;   // e.g. "CTAS view_name" or "SELECT FROM fruit"
  color: string;
  bg: string;
}

/**
 * The graph stores raw entity keys like "TABLE#db.table" and
 * "QUERY#uuid". Anywhere the UI displays one of these (impact lists,
 * lineage graph nodes, timeline entries), it should be clickable and
 * navigate there.
 */
export function parseEntityRef(raw: string): Selection | null {
  if (raw.startsWith("TABLE#")) {
    const rest = raw.slice("TABLE#".length);
    const dot = rest.indexOf(".");
    if (dot === -1) return null;
    return { kind: "table", database: rest.slice(0, dot), table: rest.slice(dot + 1) };
  }
  if (raw.startsWith("QUERY#")) {
    return { kind: "query", queryId: raw.slice("QUERY#".length) };
  }
  return null;
}

export function parseQuerySummary(q: QueryMeta | string, queryText?: string): QuerySummary {
  let queryId = typeof q === "string" ? q : q.query_id;
  if (queryId.startsWith("QUERY#")) {
    queryId = queryId.slice("QUERY#".length);
  }
  const text = (typeof q === "object" ? q.query_text : queryText) || "";
  const shortId = queryId.slice(0, 8);

  if (!text) {
    return {
      action: "QUERY",
      target: shortId,
      fullLabel: `query ${shortId}…`,
      color: "#d97706",
      bg: "#fef3c7",
    };
  }

  const cleanText = text.trim().replace(/\s+/g, " ");
  const upper = cleanText.toUpperCase();

  // Match CREATE TABLE ... AS SELECT ...
  if (upper.includes("CREATE TABLE") && upper.includes("AS SELECT")) {
    const match = cleanText.match(/CREATE\s+TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?([^\s\()]+)/i);
    const tableName = match ? match[1].split(".").pop() : "";
    return {
      action: "CTAS",
      target: tableName || shortId,
      fullLabel: tableName ? `CTAS ${tableName}` : `CTAS (${shortId})`,
      color: "#059669",
      bg: "#d1fae5",
    };
  }

  // Match CREATE VIEW
  if (upper.includes("CREATE VIEW")) {
    const match = cleanText.match(/CREATE\s+VIEW\s+(?:IF\s+NOT\s+EXISTS\s+)?([^\s\()]+)/i);
    const viewName = match ? match[1].split(".").pop() : "";
    return {
      action: "VIEW",
      target: viewName || shortId,
      fullLabel: viewName ? `VIEW ${viewName}` : `VIEW (${shortId})`,
      color: "#7c3aed",
      bg: "#f3e8ff",
    };
  }

  // Match INSERT INTO
  if (upper.includes("INSERT INTO")) {
    const match = cleanText.match(/INSERT\s+INTO\s+([^\s\()]+)/i);
    const tableName = match ? match[1].split(".").pop() : "";
    return {
      action: "INSERT",
      target: tableName || shortId,
      fullLabel: tableName ? `INSERT INTO ${tableName}` : `INSERT (${shortId})`,
      color: "#d97706",
      bg: "#fef3c7",
    };
  }

  // Match SELECT FROM
  if (upper.startsWith("SELECT")) {
    const match = cleanText.match(/FROM\s+([^\s\(),]+)/i);
    const tableName = match ? match[1].split(".").pop() : "";
    return {
      action: "SELECT",
      target: tableName || shortId,
      fullLabel: tableName ? `SELECT FROM ${tableName}` : `SELECT (${shortId})`,
      color: "#2563eb",
      bg: "#dbeafe",
    };
  }

  // Generic CREATE
  if (upper.startsWith("CREATE")) {
    return {
      action: "CREATE",
      target: shortId,
      fullLabel: `CREATE (${shortId})`,
      color: "#059669",
      bg: "#d1fae5",
    };
  }

  // Fallback
  return {
    action: "QUERY",
    target: shortId,
    fullLabel: `query ${shortId}…`,
    color: "#d97706",
    bg: "#fef3c7",
  };
}

export function friendlyLabel(raw: string, queriesMap?: Record<string, QueryMeta>): string {
  if (raw.startsWith("TABLE#")) return raw.slice("TABLE#".length);
  if (raw.startsWith("QUERY#")) {
    const qid = raw.slice("QUERY#".length);
    if (queriesMap && queriesMap[qid]) {
      return parseQuerySummary(queriesMap[qid]).fullLabel;
    }
    return `query ${qid.slice(0, 8)}…`;
  }
  return raw;
}
