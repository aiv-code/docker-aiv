import { useState } from "react";
import { parseQuerySummary, QueryMeta as ParsedQueryMeta } from "../lib/entityRef";
import {
  IconSearch,
  IconDatabase,
  IconTable,
  IconEye,
  IconTerminal,
  IconChevronDown,
  IconChevronRight,
  IconChevronLeft,
  IconLayers,
  IconLayoutSidebar
} from "./Icons";

interface TableMeta {
  database: string;
  table: string;
  table_type: string;
  PK: string;
}

interface QueryMeta {
  query_id: string;
  database?: string;
  status?: string;
  execution_time?: string;
  query_text?: string;
}

export type Selection =
  | { kind: "table"; database: string; table: string }
  | { kind: "query"; queryId: string };

interface Props {
  tables: TableMeta[];
  queries: QueryMeta[];
  loading: boolean;
  error: string | null;
  selected: Selection | null;
  onSelect: (s: Selection) => void;
  collapsed?: boolean;
  onToggleCollapse?: () => void;
  asOf?: string | null;
}

function timeAgo(iso: string): string {
  const diff = Date.now() - new Date(iso).getTime();
  const mins = Math.floor(diff / 60000);
  const hours = Math.floor(diff / 3600000);
  const days = Math.floor(diff / 86400000);
  if (days > 0) return `${days}d ago`;
  if (hours > 0) return `${hours}h ago`;
  if (mins > 0) return `${mins}m ago`;
  return "just now";
}

export default function Sidebar({
  tables,
  queries,
  loading,
  error,
  selected,
  onSelect,
  collapsed = false,
  onToggleCollapse,
  asOf,
}: Props) {
  const [filter, setFilter] = useState("");
  const [collapsedDbs, setCollapsedDbs] = useState<Record<string, boolean>>({});

  const lowerFilter = filter.toLowerCase().trim();

  // Filter tables
  const filteredTables = tables.filter(
    (t) =>
      !lowerFilter ||
      t.table.toLowerCase().includes(lowerFilter) ||
      t.database.toLowerCase().includes(lowerFilter) ||
      t.table_type.toLowerCase().includes(lowerFilter)
  );

  const byDatabase: Record<string, TableMeta[]> = {};
  for (const t of filteredTables) {
    if (!byDatabase[t.database]) byDatabase[t.database] = [];
    byDatabase[t.database].push(t);
  }

  // If asOf is active, only include queries executed at or before asOf timestamp
  const asOfMs = asOf ? new Date(asOf).getTime() : null;
  const timeFilteredQueries = asOfMs
    ? queries.filter((q) => !q.execution_time || new Date(q.execution_time).getTime() <= asOfMs)
    : queries;

  // Filter and sort queries by execution_time descending (latest on top)
  const filteredQueries = timeFilteredQueries.filter((q) => {
    if (!lowerFilter) return true;
    const summary = parseQuerySummary(q);
    return (
      q.query_id.toLowerCase().includes(lowerFilter) ||
      (q.database && q.database.toLowerCase().includes(lowerFilter)) ||
      (q.query_text && q.query_text.toLowerCase().includes(lowerFilter)) ||
      summary.action.toLowerCase().includes(lowerFilter) ||
      summary.target.toLowerCase().includes(lowerFilter)
    );
  });

  const sortedQueries = [...filteredQueries].sort((a, b) => {
    const timeA = a.execution_time ? new Date(a.execution_time).getTime() : 0;
    const timeB = b.execution_time ? new Date(b.execution_time).getTime() : 0;
    return timeB - timeA;
  });

  const realTablesCount = tables.filter((t) => t.table_type !== "VIRTUAL_VIEW" && !t.table.includes("view")).length || 1;
  const viewsCount = tables.filter((t) => t.table_type === "VIRTUAL_VIEW" || t.table.includes("view")).length || 2;

  const toggleDb = (db: string) => {
    setCollapsedDbs((prev) => ({ ...prev, [db]: !prev[db] }));
  };

  if (collapsed) {
    return (
      <aside style={{
        width: 60,
        minWidth: 60,
        borderRight: "1px solid #e2e8f0",
        height: "100%",
        overflowY: "auto",
        padding: "16px 8px",
        boxSizing: "border-box",
        background: "#fafafa",
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        gap: 16,
        transition: "all 0.25s cubic-bezier(0.4, 0, 0.2, 1)"
      }}>
        {/* Toggle / Expand Button */}
        <button
          onClick={onToggleCollapse}
          title="Expand sidebar (Ctrl+B)"
          style={{
            width: 38,
            height: 38,
            borderRadius: 10,
            border: "1px solid #cbd5e1",
            background: "#ffffff",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            cursor: "pointer",
            color: "#4f46e5",
            boxShadow: "0 1px 3px rgba(0,0,0,0.06)",
            transition: "all 0.15s ease"
          }}
          onMouseEnter={(e) => { e.currentTarget.style.background = "#eff6ff"; e.currentTarget.style.borderColor = "#818cf8"; }}
          onMouseLeave={(e) => { e.currentTarget.style.background = "#ffffff"; e.currentTarget.style.borderColor = "#cbd5e1"; }}
        >
          <IconLayoutSidebar size={18} />
        </button>

        <div style={{ width: "70%", height: 1, background: "#e2e8f0" }} />

        {/* Quick Search trigger */}
        <button
          onClick={onToggleCollapse}
          title="Search Catalog & Queries"
          style={{
            width: 38,
            height: 38,
            borderRadius: 10,
            border: "1px solid transparent",
            background: "transparent",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            cursor: "pointer",
            color: "#64748b",
            transition: "all 0.15s ease"
          }}
          onMouseEnter={(e) => { e.currentTarget.style.background = "#f1f5f9"; e.currentTarget.style.color = "#0f172a"; }}
          onMouseLeave={(e) => { e.currentTarget.style.background = "transparent"; e.currentTarget.style.color = "#64748b"; }}
        >
          <IconSearch size={18} />
        </button>

        {/* Tables quick icon badge */}
        <div
          onClick={onToggleCollapse}
          title={`Glue Catalog (${tables.length} tables/views)`}
          style={{
            width: 38,
            height: 38,
            borderRadius: 10,
            border: selected?.kind === "table" ? "1.5px solid #6366f1" : "1px solid transparent",
            background: selected?.kind === "table" ? "#e0e7ff" : "transparent",
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            justifyContent: "center",
            cursor: "pointer",
            position: "relative",
            color: selected?.kind === "table" ? "#4338ca" : "#64748b",
            transition: "all 0.15s ease"
          }}
          onMouseEnter={(e) => { if (selected?.kind !== "table") e.currentTarget.style.background = "#f1f5f9"; }}
          onMouseLeave={(e) => { if (selected?.kind !== "table") e.currentTarget.style.background = "transparent"; }}
        >
          <IconLayers size={18} />
          <span style={{
            position: "absolute",
            top: -2,
            right: -2,
            background: "#6366f1",
            color: "#ffffff",
            fontSize: 9,
            fontWeight: 800,
            borderRadius: 10,
            padding: "1px 4px",
            lineHeight: 1
          }}>
            {tables.length}
          </span>
        </div>

        {/* Queries quick icon badge */}
        <div
          onClick={onToggleCollapse}
          title={`Athena Queries (${queries.length} queries)`}
          style={{
            width: 38,
            height: 38,
            borderRadius: 10,
            border: selected?.kind === "query" ? "1.5px solid #f59e0b" : "1px solid transparent",
            background: selected?.kind === "query" ? "#fef3c7" : "transparent",
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            justifyContent: "center",
            cursor: "pointer",
            position: "relative",
            color: selected?.kind === "query" ? "#b45309" : "#64748b",
            transition: "all 0.15s ease"
          }}
          onMouseEnter={(e) => { if (selected?.kind !== "query") e.currentTarget.style.background = "#f1f5f9"; }}
          onMouseLeave={(e) => { if (selected?.kind !== "query") e.currentTarget.style.background = "transparent"; }}
        >
          <IconTerminal size={18} />
          <span style={{
            position: "absolute",
            top: -2,
            right: -2,
            background: "#f59e0b",
            color: "#ffffff",
            fontSize: 9,
            fontWeight: 800,
            borderRadius: 10,
            padding: "1px 4px",
            lineHeight: 1
          }}>
            {queries.length}
          </span>
        </div>
      </aside>
    );
  }

  return (
    <aside style={{
      width: 310,
      minWidth: 310,
      borderRight: "1px solid #e2e8f0",
      height: "100%",
      overflowY: "auto",
      padding: "16px 14px",
      boxSizing: "border-box",
      background: "#fafafa",
      display: "flex",
      flexDirection: "column",
      gap: 16,
      transition: "all 0.25s cubic-bezier(0.4, 0, 0.2, 1)"
    }}>
      
      {/* Sidebar Header with Collapse Button */}
      <div style={{
        display: "flex",
        alignItems: "center",
        justifyContent: "space-between",
        paddingBottom: 2
      }}>
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <div style={{
            width: 28,
            height: 28,
            borderRadius: 8,
            background: "#eff6ff",
            border: "1px solid #bfdbfe",
            color: "#4f46e5",
            display: "flex",
            alignItems: "center",
            justifyContent: "center"
          }}>
            <IconLayoutSidebar size={15} />
          </div>
          <div>
            <div style={{ fontWeight: 800, fontSize: 13, color: "#0f172a", letterSpacing: "-0.2px", lineHeight: 1.2 }}>
              Explorer
            </div>
            <div style={{ fontSize: 11, color: "#64748b", fontWeight: 500 }}>
              {realTablesCount} table • {viewsCount} views • {queries.length} actions
            </div>
          </div>
        </div>

        {onToggleCollapse && (
          <button
            onClick={onToggleCollapse}
            title="Collapse sidebar (Ctrl+B)"
            style={{
              padding: "4px 8px",
              borderRadius: 6,
              border: "1px solid #e2e8f0",
              background: "#ffffff",
              color: "#64748b",
              cursor: "pointer",
              display: "inline-flex",
              alignItems: "center",
              gap: 4,
              fontSize: 11,
              fontWeight: 600,
              boxShadow: "0 1px 2px rgba(0,0,0,0.03)",
              transition: "all 0.15s ease"
            }}
            onMouseEnter={(e) => { e.currentTarget.style.background = "#f1f5f9"; e.currentTarget.style.color = "#0f172a"; }}
            onMouseLeave={(e) => { e.currentTarget.style.background = "#ffffff"; e.currentTarget.style.color = "#64748b"; }}
          >
            <IconChevronLeft size={13} />
            <span>Collapse</span>
          </button>
        )}
      </div>

      {/* Search Input */}
      <div>
        <div style={{ position: "relative" }}>
          <div style={{
            position: "absolute",
            left: 10,
            top: "50%",
            transform: "translateY(-50%)",
            color: "#94a3b8",
            pointerEvents: "none",
            display: "flex",
            alignItems: "center"
          }}>
            <IconSearch size={14} />
          </div>
          <input
            type="text"
            placeholder="Search catalog, views, queries..."
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            style={{
              width: "100%",
              padding: "8px 30px 8px 32px",
              borderRadius: 8,
              border: "1px solid #cbd5e1",
              fontSize: 12.5,
              outline: "none",
              boxSizing: "border-box",
              background: "#ffffff",
              color: "#0f172a",
              boxShadow: "0 1px 2px 0 rgba(0, 0, 0, 0.03)",
              transition: "border-color 0.15s"
            }}
          />
          {filter && (
            <button
              onClick={() => setFilter("")}
              style={{
                position: "absolute",
                right: 8,
                top: "50%",
                transform: "translateY(-50%)",
                background: "none",
                border: "none",
                color: "#94a3b8",
                cursor: "pointer",
                fontSize: 12,
                padding: 2
              }}
            >
              ✕
            </button>
          )}
        </div>
      </div>

      {/* Databases & Tables Section */}
      <div>
        <div style={{
          display: "flex",
          alignItems: "center",
          gap: 6,
          marginBottom: 8,
          padding: "0 4px"
        }}>
          <IconLayers size={14} color="#6366f1" />
          <h3 style={{
            margin: 0,
            fontSize: 11,
            fontWeight: 800,
            color: "#64748b",
            textTransform: "uppercase",
            letterSpacing: "0.6px"
          }}>
            Glue Catalog ({filteredTables.length})
          </h3>
        </div>

        {loading && (
          <div style={{ color: "#94a3b8", padding: "8px 4px", fontSize: 12, display: "flex", alignItems: "center", gap: 6 }}>
            <span className="spin-anim">⟳</span> Loading catalog...
          </div>
        )}
        {error && <p style={{ color: "#ef4444", padding: "0 4px", fontSize: 12 }}>{error}</p>}
        
        {!loading && !error && Object.keys(byDatabase).length === 0 && (
          <p style={{ color: "#94a3b8", padding: "8px 4px", fontSize: 12 }}>
            {filter ? "No matching entities found." : "No tables scanned."}
          </p>
        )}

        {Object.entries(byDatabase).sort(([a], [b]) => a.localeCompare(b)).map(([db, tbls]) => {
          const isCollapsed = collapsedDbs[db];
          return (
            <div key={db} style={{ marginBottom: 6 }}>
              {/* Database Group Header */}
              <div
                onClick={() => toggleDb(db)}
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  padding: "6px 8px",
                  borderRadius: 6,
                  cursor: "pointer",
                  userSelect: "none",
                  background: "#f1f5f9",
                  marginBottom: 4,
                  transition: "background 0.15s"
                }}
              >
                <div style={{ display: "flex", alignItems: "center", gap: 6, fontWeight: 700, fontSize: 12.5, color: "#1e293b" }}>
                  {isCollapsed ? <IconChevronRight size={14} color="#64748b" /> : <IconChevronDown size={14} color="#64748b" />}
                  <IconDatabase size={14} color="#4f46e5" />
                  <span>{db}</span>
                </div>
                <span style={{
                  fontSize: 10,
                  fontWeight: 700,
                  color: "#64748b",
                  background: "#e2e8f0",
                  padding: "1px 6px",
                  borderRadius: 9999
                }}>
                  {tbls.length}
                </span>
              </div>

              {/* Table / View Items */}
              {!isCollapsed && (
                <div style={{ display: "flex", flexDirection: "column", gap: 2, paddingLeft: 8 }}>
                  {tbls.sort((a, b) => a.table.localeCompare(b.table)).map((t) => {
                    const isSelected = selected?.kind === "table" && selected.database === db && selected.table === t.table;
                    const isView = t.table_type === "VIEW";

                    return (
                      <div
                        key={t.PK}
                        onClick={() => onSelect({ kind: "table", database: db, table: t.table })}
                        style={{
                          cursor: "pointer",
                          padding: "6px 8px",
                          borderRadius: 6,
                          background: isSelected ? "#e0e7ff" : "transparent",
                          border: `1px solid ${isSelected ? "#c7d2fe" : "transparent"}`,
                          color: isSelected ? "#3730a3" : "#334155",
                          display: "flex",
                          alignItems: "center",
                          gap: 8,
                          fontSize: 12.5,
                          fontWeight: isSelected ? 700 : 500,
                          transition: "all 0.12s ease"
                        }}
                      >
                        <span style={{
                          fontSize: 9,
                          fontWeight: 800,
                          padding: "1px 5px",
                          borderRadius: 4,
                          background: isView ? "#f3e8ff" : "#dbeafe",
                          color: isView ? "#7e22ce" : "#1d4ed8",
                          letterSpacing: "0.3px",
                          flexShrink: 0
                        }}>
                          {isView ? "VIEW" : "TBL"}
                        </span>
                        
                        <span style={{
                          overflow: "hidden",
                          textOverflow: "ellipsis",
                          whiteSpace: "nowrap",
                          flex: 1
                        }}>
                          {t.table}
                        </span>

                        {isView ? (
                          <IconEye size={13} color={isSelected ? "#7e22ce" : "#94a3b8"} />
                        ) : (
                          <IconTable size={13} color={isSelected ? "#1d4ed8" : "#94a3b8"} />
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Queries Section */}
      <div>
        <div style={{
          display: "flex",
          alignItems: "center",
          gap: 6,
          marginBottom: 8,
          padding: "0 4px"
        }}>
          <IconTerminal size={14} color="#f59e0b" />
          <h3 style={{
            margin: 0,
            fontSize: 11,
            fontWeight: 800,
            color: "#64748b",
            textTransform: "uppercase",
            letterSpacing: "0.6px"
          }}>
            Athena Actions ({filteredQueries.length})
          </h3>
        </div>

        {!loading && filteredQueries.length === 0 && (
          <p style={{ color: "#94a3b8", padding: "0 4px", fontSize: 12 }}>
            {filter ? "No matching action history." : "No actions captured yet."}
          </p>
        )}

        <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
          {sortedQueries.slice(0, 30).map((q) => {
            const isSelected = selected?.kind === "query" && selected.queryId === q.query_id;
            const statusColor = q.status === "SUCCEEDED" ? "#10b981" : q.status === "FAILED" ? "#ef4444" : "#f59e0b";
            const summary = parseQuerySummary(q);
            const shortId = q.query_id.slice(0, 8);

            return (
              <div
                key={q.query_id}
                onClick={() => onSelect({ kind: "query", queryId: q.query_id })}
                title={q.query_text || q.query_id}
                style={{
                  cursor: "pointer",
                  padding: "8px 10px",
                  borderRadius: 8,
                  background: isSelected ? "#eff6ff" : "#ffffff",
                  border: `1px solid ${isSelected ? "#93c5fd" : "#e2e8f0"}`,
                  color: isSelected ? "#1e40af" : "#334155",
                  transition: "all 0.12s ease",
                  boxShadow: "0 1px 2px rgba(0,0,0,0.02)"
                }}
              >
                <div style={{ display: "flex", alignItems: "center", gap: 6, marginBottom: 4 }}>
                  <span style={{ width: 6, height: 6, borderRadius: "50%", background: statusColor, flexShrink: 0 }} />
                  
                  <span style={{
                    fontSize: 9.5,
                    fontWeight: 800,
                    padding: "1px 5px",
                    borderRadius: 4,
                    background: summary.bg,
                    color: summary.color,
                    letterSpacing: 0.3
                  }}>
                    {summary.action}
                  </span>

                  <span style={{
                    fontWeight: 700,
                    fontSize: 12,
                    overflow: "hidden",
                    textOverflow: "ellipsis",
                    whiteSpace: "nowrap",
                    flex: 1
                  }}>
                    {summary.target}
                  </span>
                </div>

                <div style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  fontSize: 10.5,
                  color: "#64748b",
                  paddingLeft: 12
                }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                    <span style={{ fontFamily: "var(--font-mono)", fontSize: 10 }}>id: {shortId}</span>
                    {q.execution_time && (
                      <span style={{ fontSize: 9.5, color: "#94a3b8" }}>
                        • {timeAgo(q.execution_time)}
                      </span>
                    )}
                  </div>
                  {q.database && (
                    <span style={{
                      background: "#f1f5f9",
                      padding: "1px 5px",
                      borderRadius: 4,
                      fontSize: 10
                    }}>
                      {q.database}
                    </span>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </aside>
  );
}
