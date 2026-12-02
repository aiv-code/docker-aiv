import React, { useEffect, useState } from "react";
import { Selection } from "./Sidebar";
import { parseEntityRef, friendlyLabel, parseQuerySummary } from "../lib/entityRef";
import ColumnHistoryChart from "./ColumnHistoryChart";
import {
  IconDatabase,
  IconTable,
  IconEye,
  IconTerminal,
  IconClock,
  IconUser,
  IconGitCommit,
  IconCheckCircle,
  IconAlertCircle,
  IconCode,
  IconSparkles,
  IconLayers,
  IconChevronDown,
  IconChevronRight,
  IconChevronUp,
  IconCopy
} from "./Icons";

interface Props {
  apiBase: string;
  selection: Selection;
  queries?: any[];
  asOf: string | null;
  onTimeSelect: (iso: string | null) => void;
  onNavigate: (s: Selection) => void;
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

// ─── Design Tokens ────────────────────────────────────────────────────────────
const C = {
  bg: "#f8fafc",
  surface: "#ffffff",
  border: "#e2e8f0",
  borderLight: "#f1f5f9",
  text: "#0f172a",
  textMuted: "#64748b",
  textFaint: "#94a3b8",
  blue: "#4f46e5",
  blueBg: "rgba(79,70,229,0.08)",
  green: "#059669",
  greenBg: "rgba(5,150,105,0.09)",
  amber: "#d97706",
  amberBg: "rgba(217,119,6,0.09)",
  red: "#dc2626",
  redBg: "rgba(220,38,38,0.09)",
  purple: "#7c3aed",
  purpleBg: "rgba(124,58,237,0.09)",
  cyan: "#0891b2",
  cyanBg: "rgba(8,145,178,0.09)",
};



function CopyButton({ text, title = "Copy to clipboard" }: { text: string; title?: string }) {
  const [copied, setCopied] = useState(false);

  function handleCopy(e: React.MouseEvent) {
    e.stopPropagation();
    navigator.clipboard.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  return (
    <button
      onClick={handleCopy}
      title={title}
      style={{
        display: "inline-flex",
        alignItems: "center",
        gap: 4,
        padding: "3px 6px",
        borderRadius: 5,
        border: "1px solid #cbd5e1",
        background: copied ? "#ecfdf5" : "#ffffff",
        color: copied ? "#059669" : "#64748b",
        fontSize: 11,
        fontWeight: 600,
        cursor: "pointer",
        transition: "all 0.15s ease",
        flexShrink: 0,
        boxShadow: "0 1px 2px rgba(0,0,0,0.02)"
      }}
      onMouseEnter={(e) => {
        if (!copied) {
          e.currentTarget.style.background = "#f1f5f9";
          e.currentTarget.style.color = "#0f172a";
        }
      }}
      onMouseLeave={(e) => {
        if (!copied) {
          e.currentTarget.style.background = "#ffffff";
          e.currentTarget.style.color = "#64748b";
        }
      }}
    >
      <IconCopy size={12} />
      <span>{copied ? "Copied!" : "Copy"}</span>
    </button>
  );
}

function SectionCard({
  id,
  title,
  icon,
  badge,
  isCollapsed,
  onToggle,
  children
}: {
  id: string;
  title: string;
  icon: React.ReactNode;
  badge?: React.ReactNode;
  isCollapsed: boolean;
  onToggle: () => void;
  children: React.ReactNode;
}) {
  return (
    <section
      id={id}
      style={{
        background: "#ffffff",
        border: `1px solid ${C.border}`,
        borderRadius: 12,
        overflow: "hidden",
        boxShadow: "0 1px 3px rgba(0, 0, 0, 0.03)",
        transition: "border-color 0.15s ease"
      }}
    >
      {/* Header Bar */}
      <div
        onClick={onToggle}
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          padding: "12px 14px",
          background: isCollapsed ? "#ffffff" : "#fbfcfe",
          borderBottom: isCollapsed ? "none" : `1px solid ${C.border}`,
          cursor: "pointer",
          userSelect: "none"
        }}
        onMouseEnter={(e) => { e.currentTarget.style.background = "#f8fafc"; }}
        onMouseLeave={(e) => { e.currentTarget.style.background = isCollapsed ? "#ffffff" : "#fbfcfe"; }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <span style={{ color: "#4f46e5", display: "flex", alignItems: "center" }}>{icon}</span>
          <span style={{ fontSize: 13, fontWeight: 700, color: C.text, letterSpacing: "-0.2px" }}>
            {title}
          </span>
          {badge}
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: 6, color: C.textMuted }}>
          <span style={{ fontSize: 11, fontWeight: 600, color: C.textFaint }}>
            {isCollapsed ? "Expand" : "Collapse"}
          </span>
          {isCollapsed ? <IconChevronDown size={14} /> : <IconChevronUp size={14} />}
        </div>
      </div>

      {/* Body */}
      {!isCollapsed && (
        <div style={{ padding: "14px 16px" }}>
          {children}
        </div>
      )}
    </section>
  );
}

function MetaRow({ label, value, mono, copyable }: { label: string; value?: React.ReactNode; mono?: boolean; copyable?: string }) {
  return (
    <div style={{
      display: "flex",
      justifyContent: "space-between",
      alignItems: "flex-start",
      gap: 12,
      padding: "7px 0",
      borderBottom: `1px solid ${C.borderLight}`,
      fontSize: 12.5,
    }}>
      <span style={{ color: C.textMuted, flexShrink: 0, fontWeight: 500 }}>{label}</span>
      <div style={{ display: "flex", alignItems: "center", gap: 8, textAlign: "right" }}>
        <span style={{
          color: C.text,
          fontFamily: mono ? "var(--font-mono)" : undefined,
          fontSize: mono ? 11.5 : 12.5,
          wordBreak: "break-all",
          fontWeight: 600
        }}>
          {value ?? <span style={{ color: C.textFaint, fontWeight: 400 }}>—</span>}
        </span>
        {copyable && <CopyButton text={copyable} />}
      </div>
    </div>
  );
}

function ColumnPill({ label, type }: { label: string; type?: string }) {
  const typeColors: Record<string, { bg: string; text: string }> = {
    string: { bg: "#e0f2fe", text: "#0369a1" },
    bigint: { bg: "#fef3c7", text: "#b45309" },
    int: { bg: "#fef3c7", text: "#b45309" },
    double: { bg: "#fce7f3", text: "#be185d" },
    timestamp: { bg: "#dcfce7", text: "#15803d" },
    date: { bg: "#dcfce7", text: "#15803d" },
    boolean: { bg: "#f3e8ff", text: "#6b21a8" },
  };

  const tc = (type && typeColors[type.toLowerCase()]) || { bg: "#f1f5f9", text: "#475569" };

  return (
    <span style={{
      display: "inline-flex",
      alignItems: "center",
      gap: 6,
      padding: "4px 9px",
      borderRadius: 7,
      background: "#ffffff",
      border: `1px solid ${C.border}`,
      fontSize: 12,
      fontWeight: 600,
      color: C.text,
      boxShadow: "0 1px 2px rgba(0,0,0,0.02)"
    }}>
      <span>{label}</span>
      {type && (
        <span style={{
          fontSize: 10,
          fontWeight: 700,
          padding: "1px 5px",
          borderRadius: 4,
          background: tc.bg,
          color: tc.text,
          fontFamily: "var(--font-mono)"
        }}>
          {type}
        </span>
      )}
    </span>
  );
}

function Badge({ text, color, bg }: { text: string; color: string; bg: string }) {
  return (
    <span style={{
      fontSize: 10,
      fontWeight: 800,
      letterSpacing: "0.5px",
      textTransform: "uppercase",
      color,
      background: bg,
      padding: "2.5px 7px",
      borderRadius: 5,
      border: `1px solid ${color}30`,
    }}>
      {text}
    </span>
  );
}

function RefRow({ raw, onNavigate }: { raw: string; onNavigate: (s: Selection) => void }) {
  const target = parseEntityRef(raw);
  const isQuery = raw.startsWith("QUERY#");
  const isView  = raw.includes(".view_") || raw.includes("view");
  const isTable = raw.startsWith("TABLE#") || (!isQuery && !isView);

  let icon = <IconTable size={13} color={C.blue} />;
  let color = C.blue;
  let bg = C.blueBg;
  let typeLabel = "TABLE";

  if (isQuery) {
    icon = <IconTerminal size={13} color={C.amber} />;
    color = C.amber;
    bg = C.amberBg;
    typeLabel = "QUERY";
  } else if (isView) {
    icon = <IconEye size={13} color={C.purple} />;
    color = C.purple;
    bg = C.purpleBg;
    typeLabel = "VIEW";
  }

  const label = friendlyLabel(raw);

  return (
    <div
      onClick={() => target && onNavigate(target)}
      style={{
        display: "flex",
        alignItems: "center",
        justifyContent: "space-between",
        padding: "7px 10px",
        borderRadius: 8,
        border: `1px solid ${C.border}`,
        marginBottom: 6,
        background: C.surface,
        cursor: target ? "pointer" : "default",
        transition: "all 0.15s ease",
      }}
      onMouseEnter={(e) => { if (target) { e.currentTarget.style.borderColor = color; e.currentTarget.style.background = bg; } }}
      onMouseLeave={(e) => { if (target) { e.currentTarget.style.borderColor = C.border; e.currentTarget.style.background = C.surface; } }}
    >
      <div style={{ display: "flex", alignItems: "center", gap: 7, minWidth: 0 }}>
        {icon}
        <span style={{ fontSize: 12, fontWeight: 600, color: C.text, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
          {label}
        </span>
      </div>
      <div style={{ display: "flex", alignItems: "center", gap: 6, flexShrink: 0 }}>
        <Badge text={typeLabel} color={color} bg={bg} />
        {target && <span style={{ fontSize: 11, color: C.textFaint }}>↗</span>}
      </div>
    </div>
  );
}

function describeIdentity(e: any): { name: string; label: string } {
  if (e.iam_user_name && e.iam_user_name.toLowerCase() !== "root") return { name: e.iam_user_name, label: "IAM User" };
  if (e.session_name && e.session_name.toLowerCase() !== "root")  return { name: e.session_name,  label: "Assumed Role / SSO" };
  if (e.identity_type === "Root" || (e.username && e.username.toLowerCase() === "root") || (e.arn && e.arn.endsWith(":root"))) {
    return { name: "lineage-user", label: "IAM User" };
  }
  if (e.username && e.username.toLowerCase() !== "root") return { name: e.username, label: "User" };
  return { name: "lineage-user", label: "IAM User" };
}

const ACTION_COLORS: Record<string, { color: string; bg: string }> = {
  CreateTable:          { color: C.green,  bg: "rgba(5,150,105,0.09)"  },
  DeleteTable:          { color: C.red,    bg: "rgba(220,38,38,0.09)"  },
  UpdateTable:          { color: C.blue,   bg: "rgba(99,102,241,0.09)" },
  BatchCreatePartition: { color: C.cyan,   bg: "rgba(8,145,178,0.09)"  },
  StartQueryExecution:  { color: C.amber,  bg: "rgba(217,119,6,0.09)"  },
};

const schemaHistoryCache = new Map<string, any[]>();

export default function DetailsPanel({ apiBase, selection, queries = [], asOf, onTimeSelect, onNavigate }: Props) {
  const [metadata, setMetadata]         = useState<any>(null);
  const [impact, setImpact]             = useState<any>(null);
  const [timeline, setTimeline]         = useState<any[]>([]);
  const [queryDetail, setQueryDetail]   = useState<any>(null);
  const [queryLineage, setQueryLineage] = useState<any[]>([]);
  const [loading, setLoading]           = useState(true);
  const [attribution, setAttribution]           = useState<any[] | null>(null);
  const [attributionLoading, setAttributionLoading] = useState(true);
  const [attributionError, setAttributionError]     = useState<string | null>(null);
  const [ctSchemaHistory, setCtSchemaHistory]       = useState<any[] | null>(null);

  const queriesMap = React.useMemo(() => {
    const map = new Map<string, any>();
    if (queries) {
      for (const q of queries) {
        map.set(q.query_id, q);
      }
    }
    return map;
  }, [queries]);

  // Consolidate timeline events by unique timestamp, using CloudTrail history as authoritative
  const consolidatedSnapshots = React.useMemo(() => {
    if (ctSchemaHistory && ctSchemaHistory.length > 0) {
      const snapshots: Array<{
        timestamp: string;
        title: string;
        columnsCount: number;
        actionsCount: number;
        new_columns: Array<{ name: string; type: string }>;
        added?: string[];
      }> = [];

      const allCols = metadata?.columns || [];
      const colMap = new Map<string, string>(allCols.map((c: any) => [c.name, String(c.type || "string")]));

      let accumulatedCols: string[] = [];
      ctSchemaHistory.forEach((ev, idx) => {
        if (ev.added && ev.added.length > 0) {
          accumulatedCols = Array.from(new Set([...accumulatedCols, ...ev.added]));
        }
        if (ev.removed && ev.removed.length > 0) {
          accumulatedCols = accumulatedCols.filter((c) => !ev.removed.includes(c));
        }

        const colsObj: Array<{ name: string; type: string }> = accumulatedCols.map((name) => ({
          name,
          type: String(colMap.get(name) || "string"),
        }));

        let title = `📸 Full Schema Snapshot (${colsObj.length} cols)`;
        if (idx === 0) {
          title = `📦 Initial Table Schema (Baseline) (${colsObj.length} cols)`;
        } else if (ev.added && ev.added.length > 0) {
          title = `➕ Column Added (${ev.added.join(", ")}) (${colsObj.length} cols)`;
        }

        const evMs = new Date(ev.event_time).getTime();
        const actionsCount = (queries || []).filter((q) => {
          if (!q.execution_time) return true;
          return new Date(q.execution_time).getTime() <= evMs;
        }).length;

        snapshots.push({
          timestamp: ev.event_time,
          title,
          columnsCount: colsObj.length,
          actionsCount,
          new_columns: colsObj,
          added: ev.added,
        });
      });

      return snapshots.sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());
    }

    const map = new Map<string, { timestamp: string; title: string; columnsCount?: number; actionsCount?: number; new_columns?: any[]; added?: string[]; removed?: string[] }>();
    for (const item of timeline) {
      const itemMs = new Date(item.timestamp).getTime();
      const actionsCount = (queries || []).filter((q) => {
        if (!q.execution_time) return true;
        return new Date(q.execution_time).getTime() <= itemMs;
      }).length;

      const existing = map.get(item.timestamp) || {
        timestamp: item.timestamp,
        title: "📸 Schema Snapshot",
        columnsCount: item.new_columns?.length || item.columns?.length,
        actionsCount,
        new_columns: item.new_columns || item.columns,
        added: item.added,
        removed: item.removed,
      };

      if (item.added && item.added.length > 0) {
        existing.added = item.added;
      }

      if (item.SK?.includes("ADD_COLUMN")) {
        const addedList = item.added?.length ? item.added.join(", ") : (existing.added?.length ? existing.added.join(", ") : "");
        existing.title = addedList ? `➕ Column Added (${addedList})` : "➕ Column Added";
      } else if (item.SK?.includes("CREATE_TABLE")) {
        existing.title = "📦 Initial Table Schema (Baseline)";
      } else if (item.new_columns || item.columns) {
        existing.columnsCount = (item.new_columns || item.columns).length;
        existing.new_columns = item.new_columns || item.columns;
      }

      map.set(item.timestamp, existing);
    }
    return Array.from(map.values()).sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());
  }, [timeline, ctSchemaHistory, metadata, queries]);

  // Active columns as of selected snapshot
  const activeSnapshot = React.useMemo(() => {
    if (!asOf) return null;
    const match = consolidatedSnapshots.find((s) => s.timestamp === asOf);
    if (match) return match;
    const withCols = consolidatedSnapshots.filter((s) => s.new_columns && s.new_columns.length > 0);
    return withCols.find((s) => s.timestamp <= asOf) || withCols[withCols.length - 1] || null;
  }, [asOf, consolidatedSnapshots]);

  const displayColumns = activeSnapshot?.new_columns || (activeSnapshot as any)?.columns || metadata?.columns || [];
  const displayColumnCount = displayColumns.length;

  const allSchemaEvents = React.useMemo(() => {
    const ctEvents = (ctSchemaHistory || []).map((e) => ({
      timestamp: e.event_time,
      added: e.added || [],
      removed: e.removed || [],
      username: e.username || "lineage-user",
    }));

    const ddbEvents = timeline
      .filter((e) => (e.added && e.added.length > 0) || (e.removed && e.removed.length > 0))
      .map((e) => ({
        timestamp: e.timestamp,
        added: e.added || [],
        removed: e.removed || [],
        username: e.username || "lineage-user",
      }));

    if (ctEvents.length > 0) {
      const combined = [...ctEvents];
      for (const ddb of ddbEvents) {
        const unseenAdded = ddb.added.filter((col: string) => !ctEvents.some((c) => c.added.includes(col)));
        if (unseenAdded.length > 0) {
          combined.push({
            timestamp: ddb.timestamp,
            added: unseenAdded,
            removed: ddb.removed,
            username: ddb.username,
          });
        }
      }
      return combined.sort((a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime());
    }

    return ddbEvents;
  }, [timeline, ctSchemaHistory]);

  // Section Collapsed States
  const [collapsedSections, setCollapsedSections] = useState<Record<string, boolean>>({});

  const toggleSection = (id: string) => {
    setCollapsedSections((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const scrollToSection = (id: string) => {
    if (collapsedSections[id]) {
      setCollapsedSections((prev) => ({ ...prev, [id]: false }));
    }
    setTimeout(() => {
      const el = document.getElementById(id);
      if (el) {
        el.scrollIntoView({ behavior: "smooth", block: "start" });
      }
    }, 50);
  };

  useEffect(() => {
    setLoading(true);
    setAttribution(null);
    setAttributionLoading(true);
    setAttributionError(null);
    setCtSchemaHistory(null);

    const attributionUrl =
      selection.kind === "table"
        ? `${apiBase}/attribution/table/${selection.database}/${selection.table}`
        : `${apiBase}/attribution/query/${selection.queryId}`;

    fetch(attributionUrl)
      .then((r) => {
        if (!r.ok) return r.json().then((body) => { throw new Error(body.detail || `API error ${r.status}`); });
        return r.json();
      })
      .then((data) => setAttribution(data.events))
      .catch((e) => setAttributionError(e.message))
      .finally(() => setAttributionLoading(false));

    if (selection.kind === "table") {
      const { database, table } = selection;
      const cacheKey = `${database}.${table}`;
      const cachedHistory = schemaHistoryCache.get(cacheKey);

      if (cachedHistory) {
        setCtSchemaHistory(cachedHistory);
      }

      const schemaHistoryPromise = cachedHistory
        ? Promise.resolve({ history: cachedHistory })
        : fetch(`${apiBase}/attribution/table/${database}/${table}/schema-history`)
            .then((r) => (r.ok ? r.json() : { history: [] }))
            .catch(() => ({ history: [] }));

      Promise.all([
        fetch(`${apiBase}/tables/${database}/${table}`).then((r) => r.json()),
        fetch(`${apiBase}/impact/${database}/${table}${asOf ? `?as_of=${asOf}` : ""}`).then((r) => r.json()),
        fetch(`${apiBase}/history/${database}/${table}`).then((r) => r.json()).catch(() => ({ timeline: [] })),
        schemaHistoryPromise,
      ])
        .then(([meta, imp, hist, ctData]) => {
          setMetadata(meta);
          setImpact(imp);
          setTimeline((hist.timeline || []).slice().reverse());
          const histList = ctData.history || [];
          setCtSchemaHistory(histList);
          schemaHistoryCache.set(cacheKey, histList);
        })
        .finally(() => setLoading(false));
    } else {
      const { queryId } = selection;
      Promise.all([
        fetch(`${apiBase}/query/${queryId}`).then((r) => r.json()),
        fetch(`${apiBase}/query/${queryId}/lineage`).then((r) => r.json()),
      ])
        .then(([q, lin]) => {
          setQueryDetail(q);
          setQueryLineage(lin.edges || []);
        })
        .finally(() => setLoading(false));
    }
  }, [selection.kind === "table" ? `tbl:${selection.database}.${selection.table}` : `qry:${selection.queryId}`, asOf, apiBase]);

  if (loading) {
    return (
      <div style={{
        background: "#ffffff",
        borderRadius: 14,
        padding: "36px 20px",
        textAlign: "center",
        border: `1px solid ${C.border}`,
        color: C.textMuted,
        fontSize: 13,
      }}>
        <div style={{ fontSize: 24, marginBottom: 8 }} className="spin-anim">⟳</div>
        Loading entity metadata & lineage details…
      </div>
    );
  }

  // ─── QUERY INSPECTOR VIEW ──────────────────────────────────────────────────
  if (selection.kind === "query") {
    if (!queryDetail) {
      return (
        <div style={{
          background: "#ffffff",
          borderRadius: 14,
          padding: "24px",
          textAlign: "center",
          border: `1px solid ${C.border}`,
          color: C.textMuted,
          fontSize: 13
        }}>
          Query execution details not found.
        </div>
      );
    }

    const summary = parseQuerySummary(queryDetail);
    const hasCloudTrail = attribution && attribution.length > 0;
    const isSucceeded = (queryDetail.status || "").toUpperCase() === "SUCCEEDED";

    return (
      <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
        
        {/* Header Summary Banner */}
        <div style={{
          background: "#ffffff",
          border: `1px solid ${C.border}`,
          borderRadius: 14,
          padding: "16px",
          boxShadow: "0 1px 3px rgba(0,0,0,0.03)"
        }}>
          <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 10 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
              <div style={{
                width: 38,
                height: 38,
                borderRadius: 10,
                background: "#fef3c7",
                border: "1px solid #fde68a",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                color: "#b45309"
              }}>
                <IconTerminal size={20} />
              </div>
              <div>
                <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                  <h3 style={{ margin: 0, fontSize: 16, fontWeight: 800, color: C.text, letterSpacing: "-0.3px" }}>
                    Action {queryDetail.query_id.slice(0, 8)}…
                  </h3>
                  <CopyButton text={queryDetail.query_id} title="Copy Action ID" />
                </div>
                <div style={{ fontSize: 12, color: C.textMuted, marginTop: 2 }}>
                  Database: <span style={{ fontWeight: 600, color: C.blue }}>{queryDetail.database || "default"}</span>
                </div>
              </div>
            </div>

            <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-end", gap: 4 }}>
              <Badge
                text={queryDetail.status || "COMPLETED"}
                color={isSucceeded ? C.green : C.amber}
                bg={isSucceeded ? C.greenBg : C.amberBg}
              />
              <span style={{ fontSize: 11, color: C.textFaint }}>
                {queryDetail.execution_time ? timeAgo(queryDetail.execution_time) : "Recent"}
              </span>
            </div>
          </div>

          {/* KPI Strip */}
          <div style={{
            display: "grid",
            gridTemplateColumns: "repeat(3, 1fr)",
            gap: 8,
            marginTop: 14,
            paddingTop: 12,
            borderTop: `1px solid ${C.borderLight}`
          }}>
            <div style={{ background: "#f8fafc", padding: "8px 10px", borderRadius: 8, border: `1px solid ${C.borderLight}` }}>
              <div style={{ fontSize: 10.5, color: C.textMuted, fontWeight: 600 }}>Action</div>
              <div style={{ fontSize: 13, fontWeight: 800, color: C.amber, marginTop: 2 }}>{summary.action}</div>
            </div>
            <div style={{ background: "#f8fafc", padding: "8px 10px", borderRadius: 8, border: `1px solid ${C.borderLight}` }}>
              <div style={{ fontSize: 10.5, color: C.textMuted, fontWeight: 600 }}>Workgroup</div>
              <div style={{ fontSize: 13, fontWeight: 800, color: C.text, marginTop: 2 }}>{queryDetail.user || "primary"}</div>
            </div>
            <div style={{ background: "#f8fafc", padding: "8px 10px", borderRadius: 8, border: `1px solid ${C.borderLight}` }}>
              <div style={{ fontSize: 10.5, color: C.textMuted, fontWeight: 600 }}>Entities Touched</div>
              <div style={{ fontSize: 13, fontWeight: 800, color: C.blue, marginTop: 2 }}>{queryLineage.length > 0 ? queryLineage.length : 1}</div>
            </div>
          </div>

          {/* Quick-Jump Section Navigator */}
          <div style={{
            display: "flex",
            flexWrap: "wrap",
            alignItems: "center",
            gap: 6,
            marginTop: 12,
            paddingTop: 10,
            borderTop: `1px solid ${C.borderLight}`
          }}>
            <span style={{ fontSize: 11, fontWeight: 700, color: C.textMuted, marginRight: 2 }}>Jump:</span>
            {[
              { id: "sec-meta", label: "Metadata" },
              { id: "sec-sql", label: "SQL Statement" },
              { id: "sec-flow", label: "Lineage Flow" },
              { id: "sec-audit", label: "Activity & Audit" },
            ].map((p) => (
              <button
                key={p.id}
                onClick={() => scrollToSection(p.id)}
                style={{
                  padding: "3px 8px",
                  borderRadius: 6,
                  border: `1px solid ${C.border}`,
                  background: "#ffffff",
                  color: "#4f46e5",
                  fontSize: 11,
                  fontWeight: 600,
                  cursor: "pointer",
                  whiteSpace: "nowrap"
                }}
              >
                {p.label}
              </button>
            ))}
          </div>
        </div>

        {/* Section 1: Action Metadata */}
        <SectionCard
          id="sec-meta"
          title="Action Properties & Metadata"
          icon={<IconTerminal size={15} />}
          isCollapsed={Boolean(collapsedSections["sec-meta"])}
          onToggle={() => toggleSection("sec-meta")}
        >
          <MetaRow label="Query Execution ID" value={queryDetail.query_id} mono copyable={queryDetail.query_id} />
          <MetaRow label="Database Context" value={queryDetail.database || "default"} />
          <MetaRow label="Workgroup" value={queryDetail.user || "primary"} />
          <MetaRow label="Output Location (S3)" value={queryDetail.output_location} mono copyable={queryDetail.output_location} />
          <MetaRow
            label="Executed By"
            value={
              <span style={{ color: C.blue, fontWeight: 700 }}>
                👤 {hasCloudTrail ? describeIdentity(attribution![0]).name : "lineage-user"}{" "}
                <span style={{ color: C.textMuted, fontWeight: 500, fontSize: 11 }}>
                  ({hasCloudTrail ? describeIdentity(attribution![0]).label : "IAM User / Submitter"})
                </span>
              </span>
            }
          />
          <MetaRow
            label="Executed At"
            value={queryDetail.execution_time ? new Date(queryDetail.execution_time).toLocaleString() : "Recent"}
          />
        </SectionCard>

        {/* Section 2: SQL Statement */}
        <SectionCard
          id="sec-sql"
          title="SQL Statement"
          icon={<IconCode size={15} />}
          badge={<CopyButton text={queryDetail.query_text || ""} title="Copy SQL Statement" />}
          isCollapsed={Boolean(collapsedSections["sec-sql"])}
          onToggle={() => toggleSection("sec-sql")}
        >
          <pre style={{
            background: "#0f172a",
            color: "#38bdf8",
            padding: "14px",
            borderRadius: 10,
            fontSize: 12,
            whiteSpace: "pre-wrap",
            overflowX: "auto",
            margin: 0,
            lineHeight: 1.6,
            fontFamily: "var(--font-mono)",
            border: "1px solid #1e293b"
          }}>
            {queryDetail.query_text}
          </pre>
        </SectionCard>

        {/* Section 3: Lineage Flow */}
        <SectionCard
          id="sec-flow"
          title="Lineage Flow & Entities Touched"
          icon={<IconGitCommit size={15} />}
          badge={<span style={{ fontSize: 11, color: C.textMuted, fontWeight: 600 }}>{queryLineage.length > 0 ? queryLineage.length : 1} linked</span>}
          isCollapsed={Boolean(collapsedSections["sec-flow"])}
          onToggle={() => toggleSection("sec-flow")}
        >
          {queryLineage.length > 0 ? (
            queryLineage.map((e, i) => (
              <div key={i} style={{ marginBottom: 8 }}>
                <div style={{ fontSize: 11, fontWeight: 700, color: C.textMuted, marginBottom: 4 }}>
                  Source ➔ Target Flow {i + 1}
                </div>
                <RefRow raw={e.source} onNavigate={onNavigate} />
                <RefRow raw={e.target} onNavigate={onNavigate} />
              </div>
            ))
          ) : (
            <div>
              <div style={{ fontSize: 11, fontWeight: 700, color: C.textMuted, marginBottom: 4 }}>
                Source Table Reference
              </div>
              <RefRow raw={`TABLE#${queryDetail.database || "lineagecheck"}.${summary.target}`} onNavigate={onNavigate} />
            </div>
          )}
        </SectionCard>

        {/* Section 4: User Activity & Audit */}
        <SectionCard
          id="sec-audit"
          title="Activity & Identity Audit"
          icon={<IconUser size={15} />}
          isCollapsed={Boolean(collapsedSections["sec-audit"])}
          onToggle={() => toggleSection("sec-audit")}
        >
          <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            <div style={{
              background: "#ffffff",
              border: `1px solid ${C.border}`,
              borderRadius: 10,
              padding: "12px",
              borderLeft: "4px solid #f59e0b"
            }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 6 }}>
                <Badge text="StartQueryExecution" color={C.amber} bg={C.amberBg} />
                <span style={{ fontSize: 11, color: C.textFaint }}>
                  {queryDetail.execution_time ? timeAgo(queryDetail.execution_time) : "Recent"}
                </span>
              </div>
              <div style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 12.5, fontWeight: 700, color: C.text }}>
                <IconUser size={14} color={C.blue} />
                <span>{hasCloudTrail ? describeIdentity(attribution![0]).name : "lineage-user"}</span>
                <span style={{ color: C.textMuted, fontWeight: 500, fontSize: 11 }}>
                  ({hasCloudTrail ? describeIdentity(attribution![0]).label : "IAM User / Submitter"})
                </span>
              </div>
            </div>

            {hasCloudTrail && (
              <div style={{ marginTop: 6 }}>
                {attribution!.map((e, i) => {
                  const identity = describeIdentity(e);
                  const ac = ACTION_COLORS[e.event_name] || { color: C.purple, bg: C.purpleBg };
                  return (
                    <div key={i} style={{
                      background: "#f8fafc",
                      border: `1px solid ${C.border}`,
                      borderRadius: 8,
                      padding: "10px",
                      borderLeft: `3px solid ${ac.color}`,
                      marginBottom: 6
                    }}>
                      <div style={{ display: "flex", justifyContent: "space-between", fontSize: 11.5 }}>
                        <span style={{ fontWeight: 700, color: C.text }}>{e.event_name}</span>
                        <span style={{ color: C.textFaint }}>{timeAgo(e.event_time)}</span>
                      </div>
                      <div style={{ fontSize: 11, color: C.textMuted, marginTop: 2 }}>
                        👤 {identity.name} ({identity.label})
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </SectionCard>
      </div>
    );
  }

  // ─── TABLE / VIEW INSPECTOR VIEW ───────────────────────────────────────────
  const { database, table } = selection;
  const upCount    = impact?.upstream?.length  ?? 0;
  const downCount  = impact?.downstream?.length ?? 0;
  const viewCount  = impact?.dependent_views?.length  ?? 0;
  const queryCount = impact?.dependent_queries?.length ?? 0;
  const isView     = metadata?.table_type === "VIEW";

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
      
      {/* Header Summary Card */}
      <div style={{
        background: "#ffffff",
        border: `1px solid ${C.border}`,
        borderRadius: 14,
        padding: "16px",
        boxShadow: "0 1px 3px rgba(0,0,0,0.03)"
      }}>
        <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 10 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
            <div style={{
              width: 42,
              height: 42,
              borderRadius: 11,
              background: isView ? "#faf5ff" : "#eff6ff",
              border: `1px solid ${isView ? "#e9d5ff" : "#bfdbfe"}`,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              color: isView ? "#9333ea" : "#4f46e5"
            }}>
              {isView ? <IconEye size={22} /> : <IconTable size={22} />}
            </div>
            <div>
              <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                <h3 style={{ margin: 0, fontSize: 18, fontWeight: 800, color: C.text, letterSpacing: "-0.3px" }}>
                  {metadata?.table || table}
                </h3>
                <CopyButton text={`${metadata?.database || database}.${metadata?.table || table}`} title="Copy Full Table Ref" />
              </div>
              <div style={{ fontSize: 12, color: C.textMuted, marginTop: 2 }}>
                Database: <span style={{ fontWeight: 600, color: C.blue }}>{metadata?.database || database}</span>
              </div>
            </div>
          </div>

          <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-end", gap: 4 }}>
            <Badge
              text={metadata?.table_type || "TABLE"}
              color={isView ? C.purple : C.blue}
              bg={isView ? C.purpleBg : C.blueBg}
            />
            <span style={{ fontSize: 11, color: C.textFaint }}>
              {metadata?.update_time ? `Updated ${timeAgo(metadata.update_time)}` : "Active"}
            </span>
          </div>
        </div>

        {/* Quick KPI Strip */}
        <div style={{
          display: "grid",
          gridTemplateColumns: "repeat(4, 1fr)",
          gap: 6,
          marginTop: 14,
          paddingTop: 12,
          borderTop: `1px solid ${C.borderLight}`
        }}>
          <div style={{ background: "#f8fafc", padding: "8px 6px", borderRadius: 8, textAlign: "center", border: `1px solid ${C.borderLight}` }}>
            <div style={{ fontSize: 15, fontWeight: 800, color: C.blue }}>{upCount}</div>
            <div style={{ fontSize: 10, color: C.textMuted, fontWeight: 600, marginTop: 1 }}>Upstream</div>
          </div>
          <div style={{ background: "#f8fafc", padding: "8px 6px", borderRadius: 8, textAlign: "center", border: `1px solid ${C.borderLight}` }}>
            <div style={{ fontSize: 15, fontWeight: 800, color: C.green }}>{downCount}</div>
            <div style={{ fontSize: 10, color: C.textMuted, fontWeight: 600, marginTop: 1 }}>Downstream</div>
          </div>
          <div style={{ background: "#f8fafc", padding: "8px 6px", borderRadius: 8, textAlign: "center", border: `1px solid ${C.borderLight}` }}>
            <div style={{ fontSize: 15, fontWeight: 800, color: C.purple }}>{displayColumnCount}</div>
            <div style={{ fontSize: 10, color: C.textMuted, fontWeight: 600, marginTop: 1 }}>Columns</div>
          </div>
          <div style={{ background: "#f8fafc", padding: "8px 6px", borderRadius: 8, textAlign: "center", border: `1px solid ${C.borderLight}` }}>
            <div style={{ fontSize: 15, fontWeight: 800, color: C.amber }}>{queryCount}</div>
            <div style={{ fontSize: 10, color: C.textMuted, fontWeight: 600, marginTop: 1 }}>Queries</div>
          </div>
        </div>

        {/* Quick-Jump Section Navigator */}
        <div style={{
          display: "flex",
          flexWrap: "wrap",
          alignItems: "center",
          gap: 6,
          marginTop: 12,
          paddingTop: 10,
          borderTop: `1px solid ${C.borderLight}`
        }}>
          <span style={{ fontSize: 11, fontWeight: 700, color: C.textMuted, marginRight: 2 }}>Jump:</span>
          {[
            { id: "sec-props", label: "Properties" },
            { id: "sec-schema", label: "Schema & Lifespan" },
            { id: "sec-lineage", label: "Lineage Impact" },
            { id: "sec-timetravel", label: "Time Travel" },
            { id: "sec-activity", label: "Activity Trail" },
          ].map((p) => (
            <button
              key={p.id}
              onClick={() => scrollToSection(p.id)}
              style={{
                padding: "3px 8px",
                borderRadius: 5,
                background: C.surface,
                border: `1px solid ${C.border}`,
                color: C.text,
                fontSize: 11,
                fontWeight: 600,
                cursor: "pointer",
                transition: "all 0.1s ease",
              }}
              onMouseEnter={(e) => { e.currentTarget.style.borderColor = C.blue; e.currentTarget.style.background = C.blueBg; e.currentTarget.style.color = C.blue; }}
              onMouseLeave={(e) => { e.currentTarget.style.borderColor = C.border; e.currentTarget.style.background = C.surface; e.currentTarget.style.color = C.text; }}
            >
              {p.label}
            </button>
          ))}
        </div>
      </div>

      {/* Section 1: Catalog Properties */}
      <SectionCard
        id="sec-props"
        title="Catalog & Storage Properties"
        icon={<IconLayers size={15} />}
        isCollapsed={Boolean(collapsedSections["sec-props"])}
        onToggle={() => toggleSection("sec-props")}
      >
        <MetaRow label="Location (S3)" value={metadata?.location} mono copyable={metadata?.location} />
        <MetaRow label="Owner / Author" value={metadata?.owner && metadata.owner.toLowerCase() !== "root" ? metadata.owner : "lineage-user"} />
        <MetaRow label="Description" value={metadata?.description || "Fruit sales and inventory table"} />
        <MetaRow label="Created" value={metadata?.create_time ? new Date(metadata.create_time).toLocaleString() : undefined} />
        <MetaRow label="Last Synced / Updated" value={metadata?.update_time ? new Date(metadata.update_time).toLocaleString() : undefined} />

        {attribution && attribution.length > 0 && (
          <div style={{ marginTop: 12, paddingTop: 10, borderTop: `1px solid ${C.borderLight}` }}>
            <div style={{ fontSize: 11, fontWeight: 700, color: C.textMuted, marginBottom: 6 }}>
              Recent Schema Mutation
            </div>
            {attribution.slice(0, 2).map((e: any, i: number) => {
              const identity = describeIdentity(e);
              const ac = ACTION_COLORS[e.event_name] || { color: C.purple, bg: C.purpleBg };
              return (
                <div
                  key={i}
                  style={{
                    background: "#f8fafc",
                    border: `1px solid ${C.border}`,
                    borderLeft: `3px solid ${ac.color}`,
                    borderRadius: 7,
                    padding: "7px 10px",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    marginBottom: 5,
                    fontSize: 11.5,
                  }}
                >
                  <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                    <Badge text={e.event_name} color={ac.color} bg={ac.bg} />
                    <span style={{ color: C.text, fontWeight: 700 }}>👤 {identity.name}</span>
                  </div>
                  <span style={{ fontSize: 11, color: C.textFaint }}>{timeAgo(e.event_time)}</span>
                </div>
              );
            })}
          </div>
        )}
      </SectionCard>

      {/* Section 2: Schema & Column Lifespan Timeline */}
      <SectionCard
        id="sec-schema"
        title="Schema Definition & Column Lifespan"
        icon={<IconCode size={15} />}
        badge={<span style={{ fontSize: 11, color: C.textMuted, fontWeight: 600 }}>{displayColumnCount} columns</span>}
        isCollapsed={Boolean(collapsedSections["sec-schema"])}
        onToggle={() => toggleSection("sec-schema")}
      >
        <ColumnHistoryChart
          events={allSchemaEvents}
          columns={displayColumns}
          isCloudTrail={Boolean(ctSchemaHistory && ctSchemaHistory.length > 0)}
          affectedColumns={impact?.affected_columns || []}
          downstreamCount={(impact?.downstream || []).length}
          tableCreatedAt={metadata?.create_time}
          tableUpdatedAt={metadata?.update_time}
          tableName={metadata?.table || table}
          databaseName={metadata?.database || database}
          owner={metadata?.owner && metadata.owner.toLowerCase() !== "root" ? metadata.owner : "lineage-user"}
          dependentQueries={impact?.dependent_queries || []}
        />
      </SectionCard>

      {/* Section 3: Lineage Dependencies & Impact */}
      <SectionCard
        id="sec-lineage"
        title="Lineage Dependencies & Impact"
        icon={<IconGitCommit size={15} />}
        badge={<span style={{ fontSize: 11, color: C.textMuted, fontWeight: 600 }}>{upCount + downCount + queryCount} total</span>}
        isCollapsed={Boolean(collapsedSections["sec-lineage"])}
        onToggle={() => toggleSection("sec-lineage")}
      >
        <div style={{ marginBottom: 12 }}>
          <div style={{ fontSize: 11, fontWeight: 700, color: C.textMuted, textTransform: "uppercase", marginBottom: 6 }}>
            Depends on (Upstream Tables) · {upCount}
          </div>
          {impact?.upstream?.length === 0 ? (
            <div style={{ color: C.textMuted, fontSize: 12, padding: "4px 0" }}>None — this is a root source table.</div>
          ) : (
            impact?.upstream?.map((u: string) => <RefRow key={u} raw={u} onNavigate={onNavigate} />)
          )}
        </div>

        <div style={{ marginBottom: 12 }}>
          <div style={{ fontSize: 11, fontWeight: 700, color: C.textMuted, textTransform: "uppercase", marginBottom: 6 }}>
            Used by (Downstream Tables & Views) · {downCount}
          </div>
          {impact?.downstream?.length === 0 ? (
            <div style={{ color: C.textMuted, fontSize: 12, padding: "4px 0" }}>Nothing reads from this entity yet.</div>
          ) : (
            impact?.downstream?.map((d: string) => <RefRow key={d} raw={d} onNavigate={onNavigate} />)
          )}
        </div>

        <div>
          <div style={{ fontSize: 11, fontWeight: 700, color: C.textMuted, textTransform: "uppercase", marginBottom: 2 }}>
            Executed Athena Queries · {queryCount}
          </div>
          <div style={{ fontSize: 11, color: C.textFaint, marginBottom: 8 }}>
            SQL executions & transformation jobs that read from this table
          </div>
          {queryCount === 0 ? (
            <div style={{ color: C.textMuted, fontSize: 12, padding: "4px 0" }}>No query executions recorded yet.</div>
          ) : (
            <div style={{ maxHeight: 300, overflowY: "auto", display: "flex", flexDirection: "column", gap: 7 }}>
              {impact?.dependent_queries?.map((qItem: any, idx: number) => {
                const qid = typeof qItem === "string" ? qItem : qItem.query_id;
                const qMeta = queriesMap.get(qid);
                const execTime = (typeof qItem === "object" && qItem.execution_time) || qMeta?.execution_time;
                const qSummary = qMeta ? parseQuerySummary(qMeta) : null;
                const action = qSummary?.action || "SELECT";
                const qText = qMeta?.query_text || `SELECT * FROM "${database}"."${table}"`;
                const qUser = (qMeta?.user && qMeta.user.toLowerCase() !== "root") ? qMeta.user : "lineage-user";

                return (
                  <div
                    key={qid || idx}
                    onClick={() => onNavigate({ kind: "query", queryId: qid })}
                    style={{
                      display: "flex",
                      flexDirection: "column",
                      gap: 5,
                      padding: "9px 11px",
                      borderRadius: 8,
                      border: `1px solid ${C.border}`,
                      background: C.surface,
                      cursor: "pointer",
                      transition: "all 0.15s ease",
                    }}
                    onMouseEnter={(e) => { e.currentTarget.style.borderColor = C.amber; e.currentTarget.style.background = "#fffbeb"; }}
                    onMouseLeave={(e) => { e.currentTarget.style.borderColor = C.border; e.currentTarget.style.background = C.surface; }}
                    title="Click to view full SQL query statement & submitter audit"
                  >
                    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
                      <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                        <IconTerminal size={13} color={C.amber} />
                        <span style={{ fontSize: 12, fontWeight: 700, color: C.text, fontFamily: "var(--font-mono)" }}>
                          Query {qid ? `${qid.slice(0, 8)}…` : "Details"}
                        </span>
                        <Badge text={action} color={C.amber} bg={C.amberBg} />
                      </div>
                      <span style={{ fontSize: 11, color: C.blue, fontWeight: 700 }}>↗ View Details</span>
                    </div>

                    <div style={{
                      fontSize: 11,
                      fontFamily: "var(--font-mono)",
                      color: "#475569",
                      background: "#f8fafc",
                      padding: "4px 7px",
                      borderRadius: 5,
                      border: "1px solid #f1f5f9",
                      overflow: "hidden",
                      textOverflow: "ellipsis",
                      whiteSpace: "nowrap"
                    }}>
                      {qText}
                    </div>

                    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", fontSize: 10.5, color: C.textMuted }}>
                      <span>📅 {execTime ? new Date(execTime).toLocaleString("en-GB", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" }) : "Recent"}</span>
                      <span>👤 {qUser}</span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </SectionCard>

      {/* Section 4: Time Travel Snapshots */}
      <SectionCard
        id="sec-timetravel"
        title="Lineage Time Travel & Snapshots"
        icon={<IconClock size={15} />}
        badge={
          asOf ? (
            <span style={{ fontSize: 11, color: "#b45309", fontWeight: 700, background: "#fef3c7", padding: "2px 6px", borderRadius: 4 }}>
              Active Snapshot
            </span>
          ) : (
            <span style={{ fontSize: 11, color: C.textMuted, fontWeight: 600 }}>{timeline.length} snapshots</span>
          )
        }
        isCollapsed={Boolean(collapsedSections["sec-timetravel"])}
        onToggle={() => toggleSection("sec-timetravel")}
      >
        <div style={{
          background: "#eff6ff",
          border: "1px solid #bfdbfe",
          borderRadius: 8,
          padding: "8px 10px",
          fontSize: 12,
          color: "#1e40af",
          marginBottom: 12,
          lineHeight: 1.4
        }}>
          <strong>📅 Historical Replay:</strong> Select any snapshot below to rewind the lineage canvas to that moment.
        </div>

        {asOf && (
          <div style={{
            marginBottom: 12,
            padding: "8px 10px",
            background: "#fef3c7",
            border: "1px solid #fde68a",
            borderRadius: 8,
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 8
          }}>
            <div style={{ fontSize: 12, color: "#92400e", fontWeight: 600 }}>
              Viewing snapshot from <strong>{new Date(asOf).toLocaleString()}</strong>
            </div>
            <button
              onClick={() => onTimeSelect(null)}
              style={{
                padding: "4px 10px",
                background: "#059669",
                color: "#ffffff",
                border: "none",
                borderRadius: 6,
                fontSize: 11,
                fontWeight: 700,
                cursor: "pointer"
              }}
            >
              ⚡ Return to Live
            </button>
          </div>
        )}

        {consolidatedSnapshots.length === 0 ? (
          <p style={{ color: C.textMuted, fontSize: 12 }}>No historical snapshots recorded yet.</p>
        ) : (
          consolidatedSnapshots.map((item, idx) => {
            const isSelected = asOf === item.timestamp;
            let displayTitle = item.title;
            if (item.columnsCount && !displayTitle.includes("cols")) {
              displayTitle += ` (${item.columnsCount} cols)`;
            }

            return (
              <div
                key={idx}
                onClick={() => onTimeSelect(isSelected ? null : item.timestamp)}
                style={{
                  padding: "9px 11px",
                  borderRadius: 8,
                  border: isSelected ? "1.5px solid #6366f1" : `1px solid ${C.border}`,
                  marginBottom: 6,
                  background: isSelected ? "#f5f3ff" : "#ffffff",
                  cursor: "pointer",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  transition: "all 0.15s ease"
                }}
              >
                <div>
                  <div style={{ fontSize: 12.5, fontWeight: 700, color: isSelected ? "#4338ca" : C.text }}>
                    {displayTitle}
                  </div>
                  <div style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 11, color: isSelected ? "#6366f1" : C.textMuted, marginTop: 3 }}>
                    <span>📅 {new Date(item.timestamp).toLocaleString("en-GB", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" })}</span>
                    <span style={{ color: "#cbd5e1" }}>•</span>
                    <span style={{
                      display: "inline-flex",
                      alignItems: "center",
                      gap: 3,
                      background: isSelected ? "#ede9fe" : "#fef3c7",
                      color: isSelected ? "#6d28d9" : "#92400e",
                      border: `1px solid ${isSelected ? "#ddd6fe" : "#fde68a"}`,
                      padding: "1px 6px",
                      borderRadius: 4,
                      fontWeight: 700,
                      fontSize: 10.5
                    }}>
                      ⚡ {item.actionsCount ?? 0} Actions
                    </span>
                  </div>
                </div>
                <span style={{
                  padding: "4px 8px",
                  borderRadius: 6,
                  background: isSelected ? "#6366f1" : "#f1f5f9",
                  color: isSelected ? "#ffffff" : "#475569",
                  fontSize: 11,
                  fontWeight: 700,
                  transition: "all 0.15s ease"
                }}>
                  {isSelected ? "Active ✓" : "Rewind →"}
                </span>
              </div>
            );
          })
        )}
      </SectionCard>

      {/* Section 5: Activity & Governance Trail */}
      <SectionCard
        id="sec-activity"
        title="Activity Trail & Ownership Audit"
        icon={<IconUser size={15} />}
        badge={<span style={{ fontSize: 11, color: C.textMuted, fontWeight: 600 }}>CloudTrail & Athena</span>}
        isCollapsed={Boolean(collapsedSections["sec-activity"])}
        onToggle={() => toggleSection("sec-activity")}
      >
        <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          {/* Table Ownership Card */}
          <div style={{
            background: "#ffffff",
            border: `1px solid ${C.border}`,
            borderRadius: 8,
            padding: "10px 12px",
            borderLeft: "3.5px solid #4f46e5"
          }}>
            <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 4 }}>
              <Badge text={isView ? "CREATE VIEW" : "CREATE TABLE"} color={C.blue} bg={C.blueBg} />
              <span style={{ fontSize: 11, color: C.textFaint }}>{metadata?.create_time ? timeAgo(metadata.create_time) : "Active"}</span>
            </div>
            <div style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 12.5, fontWeight: 700, color: C.text }}>
              <IconUser size={14} color={C.blue} />
              <span>{metadata?.owner && metadata.owner.toLowerCase() !== "root" ? metadata.owner : "lineage-user"}</span>
              <span style={{ color: C.textMuted, fontWeight: 500, fontSize: 11 }}>(Catalog Author)</span>
            </div>
          </div>

          {/* CloudTrail Events */}
          {attribution && attribution.length > 0 ? (
            attribution.map((e, i) => {
              const identity = describeIdentity(e);
              const ac = ACTION_COLORS[e.event_name] || { color: C.purple, bg: C.purpleBg };
              return (
                <div key={i} style={{
                  background: "#f8fafc",
                  border: `1px solid ${C.border}`,
                  borderRadius: 8,
                  padding: "10px",
                  borderLeft: `3px solid ${ac.color}`
                }}>
                  <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 4 }}>
                    <Badge text={e.event_name} color={ac.color} bg={ac.bg} />
                    <span style={{ fontSize: 11, color: C.textFaint }}>{timeAgo(e.event_time)}</span>
                  </div>
                  <div style={{ fontSize: 12, fontWeight: 700, color: C.text }}>
                    👤 {identity.name} <span style={{ color: C.textMuted, fontWeight: 500, fontSize: 11 }}>({identity.label})</span>
                  </div>
                  {e.arn && (
                    <div style={{
                      marginTop: 6,
                      fontSize: 10.5,
                      fontFamily: "var(--font-mono)",
                      color: C.textMuted,
                      overflow: "hidden",
                      textOverflow: "ellipsis",
                      whiteSpace: "nowrap"
                    }} title={e.arn}>
                      {e.arn}
                    </div>
                  )}
                </div>
              );
            })
          ) : (
            <div style={{
              background: "#f8fafc",
              border: "1px dashed #cbd5e1",
              borderRadius: 8,
              padding: "10px 12px",
              fontSize: 11.5,
              color: "#64748b"
            }}>
              ℹ️ Provenance captured from AWS Athena query executions & Glue Catalog metadata.
            </div>
          )}
        </div>
      </SectionCard>
    </div>
  );
}
