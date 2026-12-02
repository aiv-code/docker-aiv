import React, { useMemo } from "react";
import ReactFlow, {
  Background,
  Controls,
  Edge,
  Node,
  Handle,
  Position,
  NodeProps,
  MarkerType
} from "reactflow";
import { Selection } from "./Sidebar";
import { parseEntityRef, friendlyLabel, parseQuerySummary, QueryMeta } from "../lib/entityRef";
import { IconDatabase, IconTable, IconEye, IconTerminal, IconGitCommit, IconSparkles } from "./Icons";

interface Props {
  centerLabel: string;
  upstream: string[];
  downstream: string[];
  columns?: Array<{ name: string; type: string }>;
  queries?: QueryMeta[];
  asOf?: string | null;
  onNavigate?: (s: Selection) => void;
  onResetTime?: () => void;
}

// ─── Custom ReactFlow Node Components ──────────────────────────────────────────

const TableNodeComponent: React.FC<NodeProps> = ({ data }) => {
  const isView = data.isView;
  return (
    <div style={{
      background: isView ? "linear-gradient(135deg, #ffffff 0%, #faf5ff 100%)" : "linear-gradient(135deg, #ffffff 0%, #f8fafc 100%)",
      border: `1.5px solid ${isView ? "#c084fc" : "#cbd5e1"}`,
      borderRadius: 10,
      padding: "10px 14px",
      minWidth: 160,
      boxShadow: "0 4px 6px -1px rgba(0, 0, 0, 0.05), 0 2px 4px -1px rgba(0, 0, 0, 0.03)",
      cursor: "pointer",
      position: "relative"
    }}>
      <Handle type="target" position={Position.Left} style={{ background: isView ? "#a855f7" : "#3b82f6", width: 8, height: 8 }} />
      <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 4 }}>
        {isView ? <IconEye size={15} color="#7e22ce" /> : <IconTable size={15} color="#1d4ed8" />}
        <span style={{
          fontSize: 9.5,
          fontWeight: 800,
          padding: "1px 5px",
          borderRadius: 4,
          background: isView ? "#f3e8ff" : "#dbeafe",
          color: isView ? "#7e22ce" : "#1d4ed8"
        }}>
          {isView ? "VIEW" : "TBL"}
        </span>
      </div>
      <div style={{ fontWeight: 700, fontSize: 12.5, color: "#0f172a", whiteSpace: "nowrap" }}>
        {data.label}
      </div>
      <Handle type="source" position={Position.Right} style={{ background: isView ? "#a855f7" : "#3b82f6", width: 8, height: 8 }} />
    </div>
  );
};

const CenterNodeComponent: React.FC<NodeProps> = ({ data }) => {
  const [expanded, setExpanded] = React.useState(false);
  const [filter, setFilter] = React.useState("");
  const columns: Array<{ name: string; type: string }> = data.columns || [];

  const filtered = columns.filter((c) =>
    c.name.toLowerCase().includes(filter.toLowerCase()) ||
    c.type.toLowerCase().includes(filter.toLowerCase())
  );

  const getColIcon = (type: string) => {
    const t = (type || "").toLowerCase();
    if (t.includes("int") || t.includes("double") || t.includes("float") || t.includes("decimal") || t.includes("bigint") || t.includes("number")) {
      return <span style={{ color: "#2563eb", fontWeight: 800, fontSize: 11, width: 14, textAlign: "center" }}>#</span>;
    }
    if (t.includes("string") || t.includes("varchar") || t.includes("char") || t.includes("text")) {
      return <span style={{ color: "#059669", fontWeight: 800, fontSize: 11, width: 14, textAlign: "center" }}>A</span>;
    }
    if (t.includes("date") || t.includes("time")) {
      return <span style={{ color: "#d97706", fontSize: 11, width: 14, textAlign: "center" }}>📅</span>;
    }
    if (t.includes("bool")) {
      return <span style={{ color: "#7c3aed", fontWeight: 800, fontSize: 11, width: 14, textAlign: "center" }}>?</span>;
    }
    return <span style={{ color: "#64748b", fontSize: 11, width: 14, textAlign: "center" }}>•</span>;
  };

  return (
    <div style={{
      background: "#ffffff",
      color: "#0f172a",
      borderRadius: 12,
      minWidth: 220,
      maxWidth: 290,
      border: "2px solid #3b82f6",
      boxShadow: "0 10px 25px -5px rgba(59, 130, 246, 0.3), 0 4px 6px -2px rgba(0, 0, 0, 0.05)",
      position: "relative",
      overflow: "hidden"
    }}>
      <Handle type="target" position={Position.Left} style={{ background: "#3b82f6", width: 9, height: 9 }} />
      
      {/* Node Header */}
      <div style={{
        background: "linear-gradient(135deg, #2563eb 0%, #1d4ed8 100%)",
        padding: "10px 14px",
        color: "#ffffff",
      }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 3 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
            <IconSparkles size={14} color="#fbbf24" />
            <span style={{ fontSize: 9.5, fontWeight: 800, letterSpacing: "0.5px", color: "#93c5fd", textTransform: "uppercase" }}>
              TARGET ENTITY
            </span>
          </div>
          <span style={{ fontSize: 9.5, fontWeight: 700, background: "rgba(255,255,255,0.2)", padding: "1px 6px", borderRadius: 4 }}>
            GLUE
          </span>
        </div>
        <div style={{ fontWeight: 800, fontSize: 13.5, letterSpacing: "-0.2px", wordBreak: "break-all" }}>
          {data.label}
        </div>
      </div>

      {/* Expand / Collapse Button Bar */}
      <div
        onClick={(e) => {
          e.stopPropagation();
          setExpanded(!expanded);
        }}
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          padding: "7px 12px",
          background: expanded ? "#f1f5f9" : "#f8fafc",
          borderTop: "1px solid #e2e8f0",
          borderBottom: expanded ? "1px solid #e2e8f0" : "none",
          cursor: "pointer",
          transition: "background 0.15s ease",
          userSelect: "none"
        }}
        onMouseEnter={(e) => { e.currentTarget.style.background = "#e2e8f0"; }}
        onMouseLeave={(e) => { e.currentTarget.style.background = expanded ? "#f1f5f9" : "#f8fafc"; }}
      >
        <span style={{ fontSize: 11, fontWeight: 700, color: "#2563eb" }}>
          {columns.length > 0 ? `${columns.length} columns` : "Schema"}
        </span>
        <span style={{ fontSize: 11, color: "#64748b", fontWeight: 800 }}>
          {expanded ? "⌃" : "⌄"}
        </span>
      </div>

      {/* Expanded Columns Drawer */}
      {expanded && (
        <div
          className="nowheel nodrag"
          style={{
            padding: "8px 10px",
            background: "#ffffff",
            cursor: "default"
          }}
          onMouseDown={(e) => e.stopPropagation()}
          onWheel={(e) => e.stopPropagation()}
        >
          {/* Quick Search */}
          {columns.length > 4 && (
            <div style={{ marginBottom: 6 }}>
              <input
                type="text"
                className="nowheel nodrag"
                value={filter}
                onChange={(e) => setFilter(e.target.value)}
                onClick={(e) => e.stopPropagation()}
                onKeyDown={(e) => e.stopPropagation()}
                placeholder="🔍 Find column..."
                style={{
                  width: "100%",
                  padding: "5px 8px",
                  fontSize: 11,
                  border: "1px solid #cbd5e1",
                  borderRadius: 6,
                  outline: "none",
                  boxSizing: "border-box",
                  fontFamily: "var(--font-mono)",
                  background: "#f8fafc",
                  cursor: "text"
                }}
              />
            </div>
          )}

          {/* Columns Scrollable List */}
          <div
            className="nowheel nodrag"
            onWheel={(e) => e.stopPropagation()}
            style={{
              maxHeight: 180,
              overflowY: "auto",
              display: "flex",
              flexDirection: "column",
              gap: 3,
              cursor: "default",
              overscrollBehavior: "contain"
            }}
          >
            {filtered.length === 0 ? (
              <div style={{ fontSize: 11, color: "#94a3b8", textAlign: "center", padding: "8px 0" }}>
                No matching columns
              </div>
            ) : (
              filtered.map((col) => (
                <div
                  key={col.name}
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    padding: "5px 7px",
                    borderRadius: 5,
                    fontSize: 11,
                    background: "#f8fafc",
                    border: "1px solid #f1f5f9",
                    cursor: "default"
                  }}
                >
                  <div style={{ display: "flex", alignItems: "center", gap: 6, minWidth: 0 }}>
                    {getColIcon(col.type)}
                    <span style={{ fontWeight: 700, color: "#1e293b", fontFamily: "var(--font-mono)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                      {col.name}
                    </span>
                  </div>
                  <span style={{
                    fontSize: 9.5,
                    color: "#64748b",
                    background: "#e2e8f0",
                    padding: "1px 5px",
                    borderRadius: 3,
                    fontFamily: "var(--font-mono)",
                    flexShrink: 0
                  }}>
                    {col.type}
                  </span>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      <Handle type="source" position={Position.Right} style={{ background: "#3b82f6", width: 9, height: 9 }} />
    </div>
  );
};

const QueryNodeComponent: React.FC<NodeProps> = ({ data }) => {
  const summary = data.summary;
  return (
    <div style={{
      background: "#ffffff",
      border: `1.5px solid ${summary.color}60`,
      borderRadius: 10,
      padding: "10px 14px",
      minWidth: 180,
      boxShadow: "0 4px 6px -1px rgba(0, 0, 0, 0.05)",
      cursor: "pointer",
      position: "relative"
    }}>
      <Handle type="target" position={Position.Left} style={{ background: summary.color, width: 8, height: 8 }} />
      <div style={{ display: "flex", alignItems: "center", gap: 6, marginBottom: 4 }}>
        <IconTerminal size={14} color={summary.color} />
        <span style={{
          fontSize: 9.5,
          fontWeight: 800,
          padding: "1px 5px",
          borderRadius: 4,
          background: summary.bg,
          color: summary.color
        }}>
          {summary.action}
        </span>
      </div>
      <div style={{ fontWeight: 700, fontSize: 12, color: "#1e293b", fontFamily: "var(--font-mono)" }}>
        {data.label}
      </div>
      <Handle type="source" position={Position.Right} style={{ background: summary.color, width: 8, height: 8 }} />
    </div>
  );
};

const nodeTypes = {
  tableNode: TableNodeComponent,
  centerNode: CenterNodeComponent,
  queryNode: QueryNodeComponent,
};

function getNodeConfig(rawId: string, queriesMap: Record<string, QueryMeta>) {
  if (rawId.startsWith("QUERY#")) {
    const qid = rawId.slice("QUERY#".length);
    const q = queriesMap[qid];
    const summary = parseQuerySummary(q || qid);
    return {
      type: "queryNode",
      label: summary.fullLabel,
      summary,
      raw: rawId
    };
  }

  const isView = rawId.includes("view");
  return {
    type: "tableNode",
    label: friendlyLabel(rawId),
    isView,
    raw: rawId
  };
}

export default function LineageGraph({ centerLabel, upstream, downstream, columns = [], queries = [], asOf, onNavigate, onResetTime }: Props) {
  const containerRef = React.useRef<HTMLDivElement>(null);

  React.useEffect(() => {
    if (!containerRef.current || typeof ResizeObserver === "undefined") return;
    let timeoutId: any = null;
    const observer = new ResizeObserver(() => {
      clearTimeout(timeoutId);
      timeoutId = setTimeout(() => {
        window.dispatchEvent(new Event("resize"));
      }, 50);
    });
    observer.observe(containerRef.current);
    return () => {
      observer.disconnect();
      clearTimeout(timeoutId);
    };
  }, []);

  const queriesMap = useMemo(() => {
    const map: Record<string, QueryMeta> = {};
    for (const q of queries) map[q.query_id] = q;
    return map;
  }, [queries]);

  const nodes: Node[] = [
    {
      id: "center",
      type: "centerNode",
      data: { label: centerLabel, columns },
      position: { x: 380, y: 160 },
    },
    ...upstream.map((raw, i) => {
      const config = getNodeConfig(raw, queriesMap);
      return {
        id: `up-${i}`,
        type: config.type,
        data: { label: config.label, raw, isView: config.isView, summary: config.summary },
        position: { x: 50, y: 60 + i * 85 },
      };
    }),
    ...downstream.map((raw, i) => {
      const config = getNodeConfig(raw, queriesMap);
      return {
        id: `down-${i}`,
        type: config.type,
        data: { label: config.label, raw, isView: config.isView, summary: config.summary },
        position: { x: 700, y: 60 + i * 85 },
      };
    }),
  ];

  const edges: Edge[] = [
    ...upstream.map((_, i) => ({
      id: `e-up-${i}`,
      source: `up-${i}`,
      target: "center",
      animated: true,
      style: { stroke: "#6366f1", strokeWidth: 2 },
      markerEnd: { type: MarkerType.ArrowClosed, color: "#6366f1" }
    })),
    ...downstream.map((_, i) => ({
      id: `e-down-${i}`,
      source: "center",
      target: `down-${i}`,
      animated: true,
      style: { stroke: "#10b981", strokeWidth: 2 },
      markerEnd: { type: MarkerType.ArrowClosed, color: "#10b981" }
    })),
  ];

  function handleNodeClick(_: any, node: Node) {
    if (!onNavigate) return;
    const raw = node.data?.raw as string | undefined;
    if (!raw) return;
    const target = parseEntityRef(raw);
    if (target) onNavigate(target);
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
      {asOf && (
        <div style={{
          fontSize: 12,
          color: "#92400e",
          background: "#fef3c7",
          border: "1px solid #fde68a",
          padding: "8px 14px",
          borderRadius: 8,
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 8,
          fontWeight: 600
        }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <span>📅</span>
            <span>Showing snapshot lineage state as of <strong>{new Date(asOf).toLocaleString()}</strong></span>
          </div>
          {onResetTime && (
            <button
              onClick={onResetTime}
              style={{
                padding: "4px 10px",
                background: "#b45309",
                color: "#ffffff",
                border: "none",
                borderRadius: 6,
                fontSize: 11.5,
                fontWeight: 700,
                cursor: "pointer",
                display: "inline-flex",
                alignItems: "center",
                gap: 4,
                boxShadow: "0 1px 2px rgba(0,0,0,0.1)",
                transition: "all 0.15s ease"
              }}
              onMouseEnter={(e) => { e.currentTarget.style.background = "#92400e"; }}
              onMouseLeave={(e) => { e.currentTarget.style.background = "#b45309"; }}
            >
              <span>⚡ Return to Live (Latest)</span>
            </button>
          )}
        </div>
      )}

      {/* Main ReactFlow Graph Container */}
      <div
        ref={containerRef}
        style={{
          height: 520,
          border: "1px solid #e2e8f0",
          borderRadius: 14,
          background: "linear-gradient(180deg, #ffffff 0%, #f8fafc 100%)",
          boxShadow: "0 1px 3px rgba(0, 0, 0, 0.04)",
          position: "relative",
          overflow: "hidden"
        }}
      >
        <ReactFlow
          key={`${centerLabel}-${asOf || 'live'}-${upstream.length}-${downstream.length}`}
          nodes={nodes}
          edges={edges}
          nodeTypes={nodeTypes}
          onNodeClick={handleNodeClick}
          fitView
          fitViewOptions={{ padding: 0.2 }}
        >
          <Background color="#e2e8f0" gap={20} size={1} />
          <Controls position="bottom-right" />
        </ReactFlow>
      </div>

      {/* Interactive Graph Legend Bar */}
      <div style={{
        fontSize: 12,
        color: "#475569",
        background: "#ffffff",
        border: "1px solid #e2e8f0",
        borderRadius: 10,
        padding: "10px 16px",
        display: "flex",
        flexWrap: "wrap",
        gap: 20,
        alignItems: "center",
        boxShadow: "0 1px 2px rgba(0,0,0,0.02)"
      }}>
        <div style={{ fontWeight: 700, fontSize: 11, color: "#94a3b8", textTransform: "uppercase", letterSpacing: "0.5px" }}>
          Legend
        </div>
        <span style={{ display: "flex", alignItems: "center", gap: 6 }}>
          <span style={{ width: 10, height: 10, background: "#3b82f6", borderRadius: 3 }} />
          <IconTable size={13} color="#3b82f6" /> Table Entity
        </span>
        <span style={{ display: "flex", alignItems: "center", gap: 6 }}>
          <span style={{ width: 10, height: 10, background: "#a855f7", borderRadius: 3 }} />
          <IconEye size={13} color="#a855f7" /> View Entity
        </span>
        <span style={{ display: "flex", alignItems: "center", gap: 6 }}>
          <span style={{ width: 10, height: 10, background: "#10b981", borderRadius: 3 }} />
          <IconTerminal size={13} color="#10b981" /> CTAS / Create Query
        </span>
        <span style={{ display: "flex", alignItems: "center", gap: 6 }}>
          <span style={{ width: 10, height: 10, background: "#6366f1", borderRadius: 3 }} />
          <IconGitCommit size={13} color="#6366f1" /> Select / Read Query
        </span>
      </div>
    </div>
  );
}
