import { useEffect, useState } from "react";
import Sidebar, { Selection } from "../components/Sidebar";
import RefreshBar from "../components/RefreshBar";
import DetailsPanel from "../components/DetailsPanel";
import LineageGraph from "../components/LineageGraph";
import { IconGitCommit, IconTable, IconTerminal } from "../components/Icons";

const API_BASE = process.env.NEXT_PUBLIC_API_BASE_URL || "http://localhost:8000";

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
}

interface ImpactData {
  table: string;
  upstream: string[];
  downstream: string[];
  as_of: string | null;
}

export default function Dashboard() {
  const [tables, setTables] = useState<TableMeta[]>([]);
  const [queries, setQueries] = useState<QueryMeta[]>([]);
  const [overviewLoading, setOverviewLoading] = useState(true);
  const [overviewError, setOverviewError] = useState<string | null>(null);

  const [selected, setSelected] = useState<Selection | null>(null);
  const [asOf, setAsOf] = useState<string | null>(null);
  const [graphImpact, setGraphImpact] = useState<ImpactData | null>(null);
  const [refreshCount, setRefreshCount] = useState(0);

  function loadOverview() {
    setOverviewLoading(true);
    fetch(`${API_BASE}/overview`)
      .then((r) => {
        if (!r.ok) throw new Error(`API error ${r.status}`);
        return r.json();
      })
      .then((data) => {
        setTables(data.tables || []);
        setQueries(data.queries || []);
        setOverviewError(null);
      })
      .catch((e) => {
        setOverviewError(e.message);
      })
      .finally(() => setOverviewLoading(false));
  }

  useEffect(() => {
    loadOverview();
  }, []);

  useEffect(() => {
    if (!selected && tables.length > 0) {
      const first = [...tables].sort(
        (a, b) => a.database.localeCompare(b.database) || a.table.localeCompare(b.table)
      )[0];
      setSelected({ kind: "table", database: first.database, table: first.table });
    }
  }, [tables]);

  useEffect(() => {
    if (selected?.kind !== "table") {
      setGraphImpact(null);
      return;
    }
    const url = new URL(`${API_BASE}/impact/${selected.database}/${selected.table}`);
    if (asOf) url.searchParams.set("as_of", asOf);
    fetch(url.toString())
      .then((r) => r.json())
      .then(setGraphImpact)
      .catch(() => setGraphImpact(null));
  }, [selected, asOf, refreshCount]);

  const [selectedColumns, setSelectedColumns] = useState<Array<{ name: string; type: string }>>([]);

  useEffect(() => {
    if (selected?.kind === "table") {
      const { database, table } = selected;
      if (asOf) {
        Promise.all([
          fetch(`${API_BASE}/tables/${database}/${table}`).then((r) => r.json()).catch(() => ({ columns: [] })),
          fetch(`${API_BASE}/attribution/table/${database}/${table}/schema-history`).then((r) => r.json()).catch(() => ({ history: [] })),
          fetch(`${API_BASE}/history/${database}/${table}`).then((r) => r.json()).catch(() => ({ timeline: [] })),
        ])
          .then(([meta, ctData, histData]) => {
            const ctHistory = ctData.history || [];
            const allCols = meta.columns || [];
            const colMap = new Map<string, string>(allCols.map((c: any) => [c.name, String(c.type || "string")]));

            if (ctHistory.length > 0) {
              const asOfMs = new Date(asOf).getTime();
              let accumulated: string[] = [];
              for (const ev of ctHistory) {
                const evMs = new Date(ev.event_time).getTime();
                if (evMs <= asOfMs) {
                  if (ev.added) accumulated = Array.from(new Set([...accumulated, ...ev.added]));
                  if (ev.removed) accumulated = accumulated.filter((c) => !ev.removed.includes(c));
                }
              }
              if (accumulated.length > 0) {
                setSelectedColumns(accumulated.map((name) => ({ name, type: String(colMap.get(name) || "string") })));
                return;
              }
            }

            const tl = (histData.timeline || []).slice().reverse();
            const direct = tl.find((t: any) => t.timestamp === asOf && ((t.new_columns && t.new_columns.length > 0) || (t.columns && t.columns.length > 0)));
            if (direct) {
              setSelectedColumns(direct.new_columns || direct.columns);
              return;
            }
            const withCols = tl.filter((t: any) => (t.new_columns && t.new_columns.length > 0) || (t.columns && t.columns.length > 0));
            const fallback = withCols.find((t: any) => t.timestamp <= asOf) || withCols[withCols.length - 1];
            setSelectedColumns(fallback?.new_columns || fallback?.columns || allCols);
          })
          .catch(() => setSelectedColumns([]));
      } else {
        fetch(`${API_BASE}/tables/${database}/${table}`)
          .then((r) => r.json())
          .then((data) => setSelectedColumns(data.columns || []))
          .catch(() => setSelectedColumns([]));
      }
    } else {
      setSelectedColumns([]);
    }
  }, [selected, asOf, refreshCount]);

  const [queryGraphData, setQueryGraphData] = useState<{
    query: any;
    sources: string[];
    targets: string[];
  } | null>(null);

  useEffect(() => {
    if (selected?.kind !== "query") {
      setQueryGraphData(null);
      return;
    }
    Promise.all([
      fetch(`${API_BASE}/query/${selected.queryId}`).then((r) => (r.ok ? r.json() : null)),
      fetch(`${API_BASE}/query/${selected.queryId}/lineage`).then((r) => (r.ok ? r.json() : { edges: [] })),
    ])
      .then(([q, lin]) => {
        if (!q) return;
        const sources: string[] = [];
        const targets: string[] = [];
        for (const e of lin.edges || []) {
          if (e.target && !sources.includes(e.target)) sources.push(e.target);
          if (e.source && !targets.includes(e.source) && e.source !== `QUERY#${selected.queryId}`) {
            targets.push(e.source);
          }
        }
        if (sources.length === 0 && q.database) {
          const db = q.database;
          for (const t of tables) {
            if (t.database === db && (q.query_text || "").toLowerCase().includes(t.table.toLowerCase())) {
              sources.push(`TABLE#${t.database}.${t.table}`);
            }
          }
        }
        setQueryGraphData({ query: q, sources, targets });
      })
      .catch(() => setQueryGraphData(null));
  }, [selected, refreshCount, tables]);

  interface NavigationHistoryItem {
    selection: Selection;
    asOf: string | null;
  }

  const [historyStack, setHistoryStack] = useState<NavigationHistoryItem[]>([]);

  function handleSelect(s: Selection, addToHistory = true, keepAsOf = true) {
    if (
      addToHistory &&
      selected &&
      (selected.kind !== s.kind ||
        (selected.kind === "table" && s.kind === "table" && (selected.table !== s.table || selected.database !== s.database)) ||
        (selected.kind === "query" && s.kind === "query" && selected.queryId !== s.queryId))
    ) {
      setHistoryStack((prev) => [...prev, { selection: selected, asOf }]);
    }
    setSelected(s);
    if (!keepAsOf) {
      setAsOf(null);
    }
  }

  function handleGoBack() {
    if (historyStack.length > 0) {
      const prev = historyStack[historyStack.length - 1];
      setHistoryStack((s) => s.slice(0, -1));
      setSelected(prev.selection);
      setAsOf(prev.asOf);
    } else if (tables.length > 0) {
      setSelected({ kind: "table", database: tables[0].database, table: tables[0].table });
      setAsOf(null);
    }
  }

  function handleRefreshed() {
    setRefreshCount((c) => c + 1);
    loadOverview();
  }

  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [detailsWidth, setDetailsWidth] = useState<number>(490);
  const [isDraggingDetails, setIsDraggingDetails] = useState(false);

  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "b") {
        e.preventDefault();
        setSidebarCollapsed((prev) => !prev);
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, []);

  useEffect(() => {
    if (!isDraggingDetails) return;

    function handleMouseMove(e: MouseEvent) {
      const newWidth = window.innerWidth - e.clientX;
      if (newWidth >= 340 && newWidth <= Math.min(850, window.innerWidth - 300)) {
        setDetailsWidth(newWidth);
      }
    }

    function handleMouseUp() {
      setIsDraggingDetails(false);
    }

    document.addEventListener("mousemove", handleMouseMove);
    document.addEventListener("mouseup", handleMouseUp);
    return () => {
      document.removeEventListener("mousemove", handleMouseMove);
      document.removeEventListener("mouseup", handleMouseUp);
    };
  }, [isDraggingDetails]);

  const canGoBack = historyStack.length > 0 || selected?.kind === "query";

  return (
    <div style={{
      display: "flex",
      height: "100vh",
      background: "#f8fafc",
      overflow: "hidden",
      userSelect: isDraggingDetails ? "none" : "auto",
      cursor: isDraggingDetails ? "col-resize" : "auto"
    }}>
      
      {/* Sidebar Navigation */}
      <Sidebar
        tables={tables}
        queries={queries}
        loading={overviewLoading}
        error={overviewError}
        selected={selected}
        onSelect={handleSelect}
        collapsed={sidebarCollapsed}
        onToggleCollapse={() => setSidebarCollapsed(!sidebarCollapsed)}
        asOf={asOf}
      />

      {/* Main Workspace Area */}
      <div style={{ flex: 1, display: "flex", flexDirection: "column", minWidth: 0, height: "100vh" }}>
        
        {/* Top Action Header */}
        <RefreshBar apiBase={API_BASE} tables={tables} queries={queries} onRefreshed={handleRefreshed} />

        <div style={{ flex: 1, display: "flex", minHeight: 0 }}>
          
          {/* Main Visual Canvas Area */}
          <main style={{ flex: 1, padding: 24, overflowY: "auto", display: "flex", flexDirection: "column", gap: 16 }}>
            
            {!overviewLoading && !overviewError && tables.length === 0 && queries.length === 0 && (
              <div style={{
                textAlign: "center",
                padding: "60px 20px",
                background: "#ffffff",
                borderRadius: 14,
                border: "1px solid #e2e8f0"
              }}>
                <div style={{ fontSize: 32, marginBottom: 12 }}>⚡</div>
                <h3 style={{ margin: 0, fontSize: 16, color: "#0f172a" }}>No Lineage Data Found</h3>
                <p style={{ color: "#64748b", fontSize: 13, marginTop: 4 }}>
                  Click <strong>Sync Lineage</strong> above to extract lineage from your AWS Glue Catalog & Athena query log.
                </p>
              </div>
            )}

            {!selected && (tables.length > 0 || queries.length > 0) && (
              <div style={{
                textAlign: "center",
                padding: "60px 20px",
                background: "#ffffff",
                borderRadius: 14,
                border: "1px solid #e2e8f0"
              }}>
                <IconGitCommit size={36} color="#6366f1" />
                <p style={{ color: "#64748b", fontSize: 14, marginTop: 12 }}>
                  Select a catalog table, view, or Athena query from the left navigation to view its interactive lineage graph.
                </p>
              </div>
            )}

            {selected?.kind === "table" && graphImpact && (
              <>
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12 }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                    {canGoBack && (
                      <button
                        onClick={handleGoBack}
                        title="Go back to previous view"
                        style={{
                          display: "inline-flex",
                          alignItems: "center",
                          gap: 6,
                          padding: "6px 12px",
                          background: "#ffffff",
                          border: "1px solid #cbd5e1",
                          borderRadius: 8,
                          fontSize: 12,
                          fontWeight: 700,
                          color: "#1e293b",
                          cursor: "pointer",
                          boxShadow: "0 1px 3px rgba(0,0,0,0.05)",
                          transition: "all 0.15s ease",
                          userSelect: "none",
                        }}
                        onMouseEnter={(e) => {
                          e.currentTarget.style.background = "#f1f5f9";
                          e.currentTarget.style.borderColor = "#94a3b8";
                        }}
                        onMouseLeave={(e) => {
                          e.currentTarget.style.background = "#ffffff";
                          e.currentTarget.style.borderColor = "#cbd5e1";
                        }}
                      >
                        <span style={{ fontSize: 14, fontWeight: 900 }}>←</span>
                        <span>Back</span>
                      </button>
                    )}

                    <div style={{
                      background: "#e0e7ff",
                      color: "#4338ca",
                      padding: 6,
                      borderRadius: 8,
                      display: "flex",
                      alignItems: "center"
                    }}>
                      <IconTable size={18} />
                    </div>
                    <div>
                      <h2 style={{ margin: 0, fontSize: 18, fontWeight: 800, color: "#0f172a", letterSpacing: "-0.3px" }}>
                        {graphImpact.table}
                      </h2>
                      <div style={{ fontSize: 12, color: "#64748b", marginTop: 2 }}>
                        {selected.database} database • Upstream & Downstream Flow Graph
                      </div>
                    </div>
                  </div>

                  <div style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 8,
                    fontSize: 12,
                    color: "#475569",
                    background: "#ffffff",
                    padding: "6px 12px",
                    borderRadius: 8,
                    border: "1px solid #e2e8f0"
                  }}>
                    <span style={{ fontWeight: 700, color: "#4f46e5" }}>{graphImpact.upstream.length}</span> Upstream
                    <span style={{ color: "#cbd5e1" }}>•</span>
                    <span style={{ fontWeight: 700, color: "#10b981" }}>{graphImpact.downstream.length}</span> Downstream
                  </div>
                </div>

                <LineageGraph
                  centerLabel={graphImpact.table}
                  upstream={graphImpact.upstream}
                  downstream={graphImpact.downstream}
                  columns={selectedColumns}
                  queries={queries}
                  asOf={graphImpact.as_of}
                  onNavigate={handleSelect}
                  onResetTime={() => setAsOf(null)}
                />
              </>
            )}

            {selected?.kind === "query" && (
              <>
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12 }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                    {canGoBack && (
                      <button
                        onClick={handleGoBack}
                        title="Go back to previous table"
                        style={{
                          display: "inline-flex",
                          alignItems: "center",
                          gap: 6,
                          padding: "6px 12px",
                          background: "#ffffff",
                          border: "1px solid #cbd5e1",
                          borderRadius: 8,
                          fontSize: 12,
                          fontWeight: 700,
                          color: "#1e293b",
                          cursor: "pointer",
                          boxShadow: "0 1px 3px rgba(0,0,0,0.05)",
                          transition: "all 0.15s ease",
                          userSelect: "none",
                        }}
                        onMouseEnter={(e) => {
                          e.currentTarget.style.background = "#f1f5f9";
                          e.currentTarget.style.borderColor = "#94a3b8";
                        }}
                        onMouseLeave={(e) => {
                          e.currentTarget.style.background = "#ffffff";
                          e.currentTarget.style.borderColor = "#cbd5e1";
                        }}
                      >
                        <span style={{ fontSize: 14, fontWeight: 900 }}>←</span>
                        <span>Back</span>
                      </button>
                    )}

                    <div style={{
                      background: "#fef3c7",
                      color: "#d97706",
                      padding: 6,
                      borderRadius: 8,
                      display: "flex",
                      alignItems: "center"
                    }}>
                      <IconTerminal size={18} />
                    </div>
                    <div>
                      <h2 style={{ margin: 0, fontSize: 18, fontWeight: 800, color: "#0f172a" }}>
                        Athena Query {selected.queryId.slice(0, 8)}…
                      </h2>
                      <div style={{ fontSize: 12, color: "#64748b", marginTop: 2 }}>
                        {queryGraphData?.query?.database || "Athena"} • Source & Output Lineage Flow
                      </div>
                    </div>
                  </div>

                  <div style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 8,
                    fontSize: 12,
                    color: "#475569",
                    background: "#ffffff",
                    padding: "6px 12px",
                    borderRadius: 8,
                    border: "1px solid #e2e8f0"
                  }}>
                    <span style={{ fontWeight: 700, color: "#4f46e5" }}>{queryGraphData?.sources.length ?? 0}</span> Source Tables
                    <span style={{ color: "#cbd5e1" }}>•</span>
                    <span style={{ fontWeight: 700, color: "#10b981" }}>{(queryGraphData?.targets.length ?? 0) > 0 ? queryGraphData?.targets.length : 1}</span> Output
                  </div>
                </div>

                <LineageGraph
                  centerLabel={`QUERY ${selected.queryId.slice(0, 8)}…`}
                  upstream={queryGraphData?.sources || []}
                  downstream={queryGraphData && queryGraphData.targets.length > 0 ? queryGraphData.targets : [`QUERY#${selected.queryId}`]}
                  queries={queries}
                  onNavigate={handleSelect}
                />
              </>
            )}
          </main>

          {/* Draggable Resizer Handle */}
          {selected && (
            <div
              onMouseDown={(e) => {
                e.preventDefault();
                setIsDraggingDetails(true);
              }}
              onDoubleClick={() => setDetailsWidth(490)}
              title="Drag left/right to resize panel (Double-click to reset)"
              style={{
                width: 10,
                cursor: "col-resize",
                background: isDraggingDetails ? "#e0e7ff" : "transparent",
                borderLeft: `1px solid ${isDraggingDetails ? "#6366f1" : "#e2e8f0"}`,
                position: "relative",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                zIndex: 20,
                transition: isDraggingDetails ? "none" : "all 0.15s ease",
                userSelect: "none",
                flexShrink: 0
              }}
              onMouseEnter={(e) => {
                if (!isDraggingDetails) {
                  e.currentTarget.style.background = "#eff6ff";
                  e.currentTarget.style.borderLeftColor = "#818cf8";
                }
              }}
              onMouseLeave={(e) => {
                if (!isDraggingDetails) {
                  e.currentTarget.style.background = "transparent";
                  e.currentTarget.style.borderLeftColor = "#e2e8f0";
                }
              }}
            >
              {/* Visual Grip Pill */}
              <div style={{
                width: 3.5,
                height: 36,
                borderRadius: 4,
                background: isDraggingDetails ? "#4f46e5" : "#cbd5e1",
                transition: "all 0.15s ease"
              }} />
            </div>
          )}

          {/* Right Entity Details Drawer */}
          {selected && (
            <aside style={{
              width: detailsWidth,
              minWidth: 340,
              maxWidth: "65vw",
              padding: "16px 12px",
              overflowY: "auto",
              background: "#f8fafc",
              height: "100%",
              boxSizing: "border-box",
              flexShrink: 0,
              transition: isDraggingDetails ? "none" : "width 0.05s ease"
            }}>
              <DetailsPanel
                key={`${selected.kind}-${selected.kind === "table" ? `${selected.database}.${selected.table}` : selected.queryId}-${refreshCount}`}
                apiBase={API_BASE}
                selection={selected}
                queries={queries}
                asOf={asOf}
                onTimeSelect={setAsOf}
                onNavigate={handleSelect}
              />
            </aside>
          )}
        </div>
      </div>
    </div>
  );
}
