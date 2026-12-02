import React, { useState, useMemo } from "react";
import {
  IconClock,
  IconUser,
  IconSparkles,
  IconCheckCircle,
  IconAlertCircle,
  IconTerminal,
  IconTable,
  IconGitCommit,
  IconSearch,
  IconRefreshCw,
  IconChevronDown,
  IconChevronUp
} from "./Icons";

interface Event {
  timestamp: string;
  added?: string[];
  removed?: string[];
  username?: string;
}

interface ColumnMeta {
  name: string;
  type: string;
}

interface Props {
  events: Event[];
  columns?: ColumnMeta[];
  isCloudTrail?: boolean;
  affectedColumns?: string[];
  downstreamCount?: number;
  tableCreatedAt?: string;
  tableUpdatedAt?: string;
  tableName?: string;
  databaseName?: string;
  owner?: string;
  dependentQueries?: string[];
}

interface ColumnLife {
  name: string;
  type?: string;
  addedAt: string;
  addedAtMs: number;
  updatedAt?: string | null;
  updatedAtMs?: number | null;
  removedAt: string | null;
  removedAtMs: number | null;
  addedBy?: string;
  updatedBy?: string;
  isCurrent: boolean;
  isInitialSchema: boolean;
}

function formatDateFull(iso?: string | number | null): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (isNaN(d.getTime())) return String(iso);
  return d.toLocaleString("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
}

function formatDateShort(iso?: string | number | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (isNaN(d.getTime())) return "";
  return d.toLocaleDateString("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

function formatDuration(ms: number): string {
  const days = Math.floor(ms / (1000 * 60 * 60 * 24));
  const hours = Math.floor((ms % (1000 * 60 * 60 * 24)) / (1000 * 60 * 60));
  if (days > 0) return `${days}d ${hours > 0 ? `${hours}h` : ""}`.trim();
  if (hours > 0) return `${hours}h`;
  const mins = Math.floor((ms % (1000 * 60 * 60)) / (1000 * 60));
  return `${mins > 0 ? mins : 1}m`;
}

export default function ColumnHistoryChart({
  events,
  columns = [],
  isCloudTrail = false,
  affectedColumns = [],
  downstreamCount = 0,
  tableCreatedAt,
  tableUpdatedAt,
  tableName,
  databaseName,
  owner = "lineage-user",
  dependentQueries = []
}: Props) {
  const [filter, setFilter] = useState<"all" | "current" | "removed">("all");
  const [search, setSearch] = useState("");
  const [expandedCol, setExpandedCol] = useState<string | null>(null);
  const [viewMode, setViewMode] = useState<"table" | "timeline" | "milestones">("table");

  const columnTypeMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const c of columns) {
      map.set(c.name, c.type);
    }
    return map;
  }, [columns]);

  const columnLifes: ColumnLife[] = useMemo(() => {
    const map = new Map<string, ColumnLife>();

    const safeCreated = tableCreatedAt || (events.length > 0 ? events[0].timestamp : new Date().toISOString());
    const safeCreatedMs = new Date(safeCreated).getTime();

    // 1. Sort events chronologically
    const sorted = [...events].sort(
      (a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime()
    );

    // Track which event added each column
    const firstAddedMap = new Map<string, { timestamp: string; ms: number; user: string; isInitial: boolean }>();
    const lastUpdatedMap = new Map<string, { timestamp: string; ms: number; user: string }>();
    const removedMap = new Map<string, { timestamp: string; ms: number }>();

    sorted.forEach((ev, idx) => {
      const evMs = new Date(ev.timestamp).getTime();
      const evUser = ev.username && ev.username.toLowerCase() !== "root" && ev.username.toLowerCase() !== "user" ? ev.username : owner;

      if (ev.added && ev.added.length > 0) {
        for (const colName of ev.added) {
          if (!firstAddedMap.has(colName)) {
            firstAddedMap.set(colName, {
              timestamp: ev.timestamp,
              ms: evMs,
              user: evUser,
              isInitial: idx === 0,
            });
          } else {
            lastUpdatedMap.set(colName, {
              timestamp: ev.timestamp,
              ms: evMs,
              user: evUser,
            });
          }
        }
      }

      if (ev.removed && ev.removed.length > 0) {
        for (const colName of ev.removed) {
          removedMap.set(colName, {
            timestamp: ev.timestamp,
            ms: evMs,
          });
        }
      }
    });

    // 2. Build column lifecycle from live columns
    for (const col of columns) {
      const addedInfo = firstAddedMap.get(col.name);
      const updateInfo = lastUpdatedMap.get(col.name);
      const remInfo = removedMap.get(col.name);

      const isInitial = addedInfo ? addedInfo.isInitial : true;
      const addedAt = (addedInfo && !isInitial) ? addedInfo.timestamp : safeCreated;
      const addedAtMs = (addedInfo && !isInitial) ? addedInfo.ms : safeCreatedMs;
      const addedBy = addedInfo ? addedInfo.user : owner;

      map.set(col.name, {
        name: col.name,
        type: col.type,
        addedAt,
        addedAtMs,
        updatedAt: updateInfo ? updateInfo.timestamp : (tableUpdatedAt && tableUpdatedAt > addedAt ? tableUpdatedAt : null),
        updatedAtMs: updateInfo ? updateInfo.ms : (tableUpdatedAt && tableUpdatedAt > addedAt ? new Date(tableUpdatedAt).getTime() : null),
        removedAt: remInfo ? remInfo.timestamp : null,
        removedAtMs: remInfo ? remInfo.ms : null,
        addedBy,
        updatedBy: updateInfo ? updateInfo.user : undefined,
        isCurrent: !remInfo,
        isInitialSchema: isInitial,
      });
    }

    // 3. Include any removed columns that are no longer in live columns
    removedMap.forEach((remInfo, colName) => {
      if (!map.has(colName)) {
        const addedInfo = firstAddedMap.get(colName);
        const isInitial = addedInfo ? addedInfo.isInitial : true;
        map.set(colName, {
          name: colName,
          type: columnTypeMap.get(colName) || "string",
          addedAt: (addedInfo && !isInitial) ? addedInfo.timestamp : safeCreated,
          addedAtMs: (addedInfo && !isInitial) ? addedInfo.ms : safeCreatedMs,
          updatedAt: null,
          updatedAtMs: null,
          removedAt: remInfo.timestamp,
          removedAtMs: remInfo.ms,
          addedBy: addedInfo ? addedInfo.user : owner,
          isCurrent: false,
          isInitialSchema: isInitial,
        });
      }
    });

    return Array.from(map.values());
  }, [events, columns, tableCreatedAt, tableUpdatedAt, owner, columnTypeMap]);

  const affectedSet = useMemo(() => new Set(affectedColumns), [affectedColumns]);

  const filteredCols = useMemo(() => {
    return columnLifes
      .filter((c) => {
        if (filter === "current") return c.isCurrent;
        if (filter === "removed") return !c.isCurrent;
        return true;
      })
      .filter((c) => {
        if (!search.trim()) return true;
        const q = search.toLowerCase();
        return c.name.toLowerCase().includes(q) || (c.type && c.type.toLowerCase().includes(q));
      });
  }, [columnLifes, filter, search]);

  const currentCount = columnLifes.filter((c) => c.isCurrent).length;
  const removedCount = columnLifes.length - currentCount;

  if (columnLifes.length === 0) {
    return (
      <div style={{ padding: "16px", textAlign: "center", background: "#f8fafc", borderRadius: "8px", border: "1px solid #e2e8f0", color: "#94a3b8", fontSize: 12.5 }}>
        No column schema change history recorded yet.
      </div>
    );
  }

  return (
    <div style={{ background: "#ffffff", borderRadius: 12, border: "1px solid #e2e8f0", padding: 14, boxShadow: "0 1px 3px rgba(0,0,0,0.03)", fontFamily: "sans-serif" }}>
      
      {/* Informative Explanation Banner */}
      <div style={{
        background: "#eff6ff",
        border: "1px solid #bfdbfe",
        borderRadius: 8,
        padding: "9px 12px",
        marginBottom: 12,
        fontSize: 12,
        color: "#1e40af",
        display: "flex",
        alignItems: "flex-start",
        gap: 8,
        lineHeight: 1.45
      }}>
        <IconSparkles size={16} color="#3b82f6" style={{ flexShrink: 0, marginTop: 2 }} />
        <div>
          <strong>Column Lifecycle & Modification Timeline:</strong> Tracks when columns were created in AWS Glue / Athena, subsequent schema & data modifications, and active Athena query touchpoints.
        </div>
      </div>

      {/* View Switcher Tabs & Filter Controls */}
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12, gap: 8, flexWrap: "wrap" }}>
        <div style={{ display: "flex", gap: 3, background: "#f1f5f9", padding: 3, borderRadius: 8 }}>
          <button
            onClick={() => setViewMode("table")}
            style={{
              padding: "5px 10px", fontSize: 11.5, fontWeight: 700, borderRadius: 6, border: "none", cursor: "pointer",
              background: viewMode === "table" ? "#ffffff" : "transparent",
              color: viewMode === "table" ? "#2563eb" : "#64748b",
              boxShadow: viewMode === "table" ? "0 1px 2px rgba(0,0,0,0.06)" : "none",
              transition: "all 0.15s ease",
            }}
          >
            📄 Schema Table
          </button>
          <button
            onClick={() => setViewMode("timeline")}
            style={{
              padding: "5px 10px", fontSize: 11.5, fontWeight: 700, borderRadius: 6, border: "none", cursor: "pointer",
              background: viewMode === "timeline" ? "#ffffff" : "transparent",
              color: viewMode === "timeline" ? "#2563eb" : "#64748b",
              boxShadow: viewMode === "timeline" ? "0 1px 2px rgba(0,0,0,0.06)" : "none",
              transition: "all 0.15s ease",
            }}
          >
            ⏳ Timeline Cards
          </button>
          <button
            onClick={() => setViewMode("milestones")}
            style={{
              padding: "5px 10px", fontSize: 11.5, fontWeight: 700, borderRadius: 6, border: "none", cursor: "pointer",
              background: viewMode === "milestones" ? "#ffffff" : "transparent",
              color: viewMode === "milestones" ? "#2563eb" : "#64748b",
              boxShadow: viewMode === "milestones" ? "0 1px 2px rgba(0,0,0,0.06)" : "none",
              transition: "all 0.15s ease",
            }}
          >
            📜 Change Log
          </button>
        </div>

        {/* Filter Chips */}
        <div style={{ display: "flex", gap: 4, fontSize: 11 }}>
          <button
            onClick={() => setFilter("all")}
            style={{
              padding: "3px 8px", borderRadius: 12, border: "1px solid", cursor: "pointer",
              borderColor: filter === "all" ? "#3b82f6" : "#e2e8f0",
              background: filter === "all" ? "#eff6ff" : "#ffffff",
              color: filter === "all" ? "#1d4ed8" : "#64748b",
              fontWeight: 600,
            }}
          >
            All ({columnLifes.length})
          </button>
          <button
            onClick={() => setFilter("current")}
            style={{
              padding: "3px 8px", borderRadius: 12, border: "1px solid", cursor: "pointer",
              borderColor: filter === "current" ? "#10b981" : "#e2e8f0",
              background: filter === "current" ? "#ecfdf5" : "#ffffff",
              color: filter === "current" ? "#047857" : "#64748b",
              fontWeight: 600,
            }}
          >
            Active ({currentCount})
          </button>
          {removedCount > 0 && (
            <button
              onClick={() => setFilter("removed")}
              style={{
                padding: "3px 8px", borderRadius: 12, border: "1px solid", cursor: "pointer",
                borderColor: filter === "removed" ? "#ef4444" : "#e2e8f0",
                background: filter === "removed" ? "#fef2f2" : "#ffffff",
                color: filter === "removed" ? "#b91c1c" : "#64748b",
                fontWeight: 600,
              }}
            >
              Removed ({removedCount})
            </button>
          )}
        </div>
      </div>

      {/* Instant Search Bar with Count Indicator */}
      <div style={{ marginBottom: 12, display: "flex", alignItems: "center", gap: 8 }}>
        <div style={{ flex: 1, position: "relative" }}>
          <input
            type="text"
            placeholder={`Search across ${columnLifes.length} columns (name or type)...`}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            style={{
              width: "100%", padding: "7px 10px 7px 30px", fontSize: 12, borderRadius: 7, border: "1px solid #cbd5e1", outline: "none",
              boxSizing: "border-box", background: "#ffffff",
            }}
          />
          <div style={{ position: "absolute", left: 9, top: 8, pointerEvents: "none" }}>
            <IconSearch size={14} color="#94a3b8" />
          </div>
          {search && (
            <button
              onClick={() => setSearch("")}
              style={{
                position: "absolute", right: 8, top: 6, border: "none", background: "transparent", color: "#94a3b8",
                cursor: "pointer", fontSize: 13, fontWeight: 700
              }}
            >
              ✕
            </button>
          )}
        </div>
        <span style={{ fontSize: 11, color: "#64748b", fontWeight: 600, flexShrink: 0 }}>
          {filteredCols.length} of {columnLifes.length}
        </span>
      </div>

      {/* 1. HIGH-DENSITY SCHEMA TABLE VIEW (DEFAULT - SCALES TO 500+ COLUMNS) */}
      {viewMode === "table" && (
        <div style={{
          maxHeight: 460,
          overflowY: "auto",
          border: "1px solid #e2e8f0",
          borderRadius: 8,
          background: "#ffffff"
        }}>
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12, textAlign: "left" }}>
            <thead>
              <tr style={{ background: "#f8fafc", borderBottom: "1px solid #e2e8f0", color: "#475569", fontSize: 11, fontWeight: 700, textTransform: "uppercase" }}>
                <th style={{ padding: "8px 10px" }}>Column Name & Type</th>
                <th style={{ padding: "8px 8px", width: 90 }}>Status</th>
                <th style={{ padding: "8px 8px", width: 100 }}>Created</th>
                <th style={{ padding: "8px 8px", width: 40, textAlign: "center" }}>Flow</th>
              </tr>
            </thead>
            <tbody>
              {filteredCols.map((c) => {
                const isAffected = affectedSet.has(c.name);
                const isExpanded = expandedCol === c.name;
                const activeTime = (c.removedAtMs || Date.now()) - c.addedAtMs;

                return (
                  <React.Fragment key={c.name}>
                    <tr
                      onClick={() => setExpandedCol(isExpanded ? null : c.name)}
                      style={{
                        borderBottom: "1px solid #f1f5f9",
                        cursor: "pointer",
                        background: isExpanded ? "#f8fafc" : "#ffffff",
                        transition: "background 0.15s ease"
                      }}
                      onMouseEnter={(e) => { if (!isExpanded) e.currentTarget.style.background = "#fbfcfe"; }}
                      onMouseLeave={(e) => { if (!isExpanded) e.currentTarget.style.background = "#ffffff"; }}
                    >
                      <td style={{ padding: "8px 10px" }}>
                        <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                          <span style={{ color: "#94a3b8", display: "flex", alignItems: "center" }}>
                            {isExpanded ? <IconChevronUp size={13} /> : <IconChevronDown size={13} />}
                          </span>
                          <span style={{
                            fontWeight: 700,
                            color: c.isCurrent ? "#0f172a" : "#64748b",
                            textDecoration: c.isCurrent ? "none" : "line-through"
                          }}>
                            {c.name}
                          </span>
                          {c.type && (
                            <span style={{
                              fontSize: 10,
                              color: "#0369a1",
                              background: "#e0f2fe",
                              padding: "1px 6px",
                              borderRadius: 4,
                              fontFamily: "var(--font-mono)",
                              fontWeight: 700
                            }}>
                              {c.type}
                            </span>
                          )}
                        </div>
                      </td>
                      <td style={{ padding: "8px 8px" }}>
                        <span style={{
                          fontSize: 10,
                          fontWeight: 700,
                          padding: "2px 6px",
                          borderRadius: 10,
                          background: c.isCurrent ? "#ecfdf5" : "#fee2e2",
                          color: c.isCurrent ? "#059669" : "#b91c1c",
                          border: `1px solid ${c.isCurrent ? "#a7f3d0" : "#fecaca"}`
                        }}>
                          {c.isCurrent ? "Active" : "Removed"}
                        </span>
                      </td>
                      <td style={{ padding: "8px 8px", fontSize: 11, color: "#64748b", whiteSpace: "nowrap" }}>
                        {formatDateShort(c.addedAt)}
                      </td>
                      <td style={{ padding: "8px 8px", textAlign: "center" }}>
                        {isAffected ? (
                          <span title="Column referenced in downstream views/queries" style={{ fontSize: 12 }}>⚡</span>
                        ) : (
                          <span style={{ color: "#cbd5e1" }}>—</span>
                        )}
                      </td>
                    </tr>

                    {/* Step-by-Step Lifecycle Drawer */}
                    {isExpanded && (
                      <tr>
                        <td colSpan={4} style={{ padding: "10px 14px", background: "#f8fafc", borderBottom: "1px solid #e2e8f0" }}>
                          <div style={{ position: "relative", paddingLeft: 18 }}>
                            <div style={{
                              position: "absolute",
                              left: 5,
                              top: 6,
                              bottom: 6,
                              width: 2,
                              background: "linear-gradient(180deg, #10b981 0%, #3b82f6 50%, #8b5cf6 100%)",
                              borderRadius: 2
                            }} />

                            <div style={{ marginBottom: 8, position: "relative" }}>
                              <div style={{ position: "absolute", left: -16, top: 3, width: 8, height: 8, borderRadius: "50%", background: "#10b981" }} />
                              <div style={{ fontSize: 11.5, fontWeight: 700, color: "#065f46" }}>🟢 Column Created</div>
                              <div style={{ fontSize: 11, color: "#64748b" }}>{formatDateFull(c.addedAt)} • by 👤 {c.addedBy || owner}</div>
                            </div>

                            <div style={{ marginBottom: 8, position: "relative" }}>
                              <div style={{ position: "absolute", left: -16, top: 3, width: 8, height: 8, borderRadius: "50%", background: "#3b82f6" }} />
                              <div style={{ fontSize: 11.5, fontWeight: 700, color: "#1e40af" }}>🔄 Glue / Schema Updated</div>
                              <div style={{ fontSize: 11, color: "#64748b" }}>{formatDateFull(c.updatedAt || tableUpdatedAt || c.addedAt)}</div>
                            </div>

                            <div style={{ position: "relative" }}>
                              <div style={{ position: "absolute", left: -16, top: 3, width: 8, height: 8, borderRadius: "50%", background: "#8b5cf6" }} />
                              <div style={{ fontSize: 11.5, fontWeight: 700, color: "#5b21b6" }}>⚡ Athena Lineage Tracking</div>
                              <div style={{ fontSize: 11, color: "#64748b" }}>{isAffected ? "Active in downstream flows" : "Monitored across catalog"}</div>
                            </div>
                          </div>
                        </td>
                      </tr>
                    )}
                  </React.Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* 2. INTERACTIVE STEPPED TIMELINE VIEW */}
      {viewMode === "timeline" && (
        <div style={{
          maxHeight: 480,
          overflowY: "auto",
          display: "flex",
          flexDirection: "column",
          gap: 12,
          paddingRight: 4
        }}>
          {filteredCols.map((c) => {
            const activeTime = (c.removedAtMs || Date.now()) - c.addedAtMs;
            const isAffected = affectedSet.has(c.name);

            return (
              <div
                key={c.name}
                style={{
                  background: "#fafcff",
                  border: `1px solid ${isAffected ? "#c7d2fe" : "#e2e8f0"}`,
                  borderRadius: 10,
                  padding: "12px 14px",
                  boxShadow: "0 1px 2px rgba(0,0,0,0.02)",
                  transition: "all 0.15s ease",
                }}
              >
                {/* Column Card Header */}
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 10 }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 7 }}>
                    <span style={{
                      fontSize: 13,
                      fontWeight: 800,
                      color: c.isCurrent ? "#0f172a" : "#64748b",
                      textDecoration: c.isCurrent ? "none" : "line-through",
                    }}>
                      {c.name}
                    </span>
                    {c.type && (
                      <span style={{
                        fontSize: 10,
                        color: "#0284c7",
                        background: "#e0f2fe",
                        padding: "1px 7px",
                        borderRadius: 4,
                        fontFamily: "var(--font-mono)",
                        fontWeight: 700,
                        border: "1px solid #bae6fd"
                      }}>
                        {c.type}
                      </span>
                    )}
                    {isAffected && (
                      <span style={{ fontSize: 9.5, color: "#7c3aed", background: "#f3e8ff", padding: "1px 5px", borderRadius: 4, fontWeight: 700, border: "1px solid #ddd6fe" }}>
                        ⚡ Downstream Flow
                      </span>
                    )}
                  </div>

                  <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                    <span style={{
                      fontSize: 10.5,
                      fontWeight: 700,
                      padding: "2px 8px",
                      borderRadius: 12,
                      background: c.isCurrent ? "#dcfce7" : "#fee2e2",
                      color: c.isCurrent ? "#15803d" : "#b91c1c",
                      border: `1px solid ${c.isCurrent ? "#bbf7d0" : "#fecaca"}`,
                    }}>
                      {c.isCurrent ? `Active · ${formatDuration(activeTime)}` : `Removed`}
                    </span>
                  </div>
                </div>

                {/* Stepped Timeline Sequence */}
                <div style={{ position: "relative", paddingLeft: 18, margin: "8px 0 4px" }}>
                  <div style={{
                    position: "absolute",
                    left: 5,
                    top: 6,
                    bottom: 6,
                    width: 2,
                    background: "linear-gradient(180deg, #10b981 0%, #3b82f6 50%, #8b5cf6 100%)",
                    borderRadius: 2
                  }} />

                  {/* Milestone 1: Column Creation */}
                  <div style={{ position: "relative", marginBottom: 12 }}>
                    <div style={{
                      position: "absolute",
                      left: -17,
                      top: 2,
                      width: 10,
                      height: 10,
                      borderRadius: "50%",
                      background: "#10b981",
                      border: "2px solid #ffffff",
                      boxShadow: "0 0 0 1.5px #10b981",
                    }} />
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 6 }}>
                      <div>
                        <div style={{ fontSize: 11.5, fontWeight: 700, color: "#065f46" }}>
                          🟢 Column Created
                        </div>
                        <div style={{ fontSize: 10.5, color: "#64748b", marginTop: 1 }}>
                          {c.isInitialSchema ? "Created with initial table schema" : "Added via ALTER TABLE / Glue Update"}
                        </div>
                      </div>
                      <span style={{ fontSize: 11, color: "#047857", fontWeight: 700, whiteSpace: "nowrap", fontFamily: "var(--font-mono)" }}>
                        {formatDateFull(c.addedAt)}
                      </span>
                    </div>
                  </div>

                  {/* Milestone 2: Glue Catalog Update */}
                  <div style={{ position: "relative", marginBottom: 12 }}>
                    <div style={{
                      position: "absolute",
                      left: -17,
                      top: 2,
                      width: 10,
                      height: 10,
                      borderRadius: "50%",
                      background: "#3b82f6",
                      border: "2px solid #ffffff",
                      boxShadow: "0 0 0 1.5px #3b82f6",
                    }} />
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 6 }}>
                      <div>
                        <div style={{ fontSize: 11.5, fontWeight: 700, color: "#1e40af" }}>
                          🔄 Glue / Schema Updated
                        </div>
                        <div style={{ fontSize: 10.5, color: "#64748b", marginTop: 1 }}>
                          Catalog metadata synchronized & schema verified
                        </div>
                      </div>
                      <span style={{ fontSize: 11, color: "#1d4ed8", fontWeight: 700, whiteSpace: "nowrap", fontFamily: "var(--font-mono)" }}>
                        {formatDateFull(c.updatedAt || tableUpdatedAt || c.addedAt)}
                      </span>
                    </div>
                  </div>

                  {/* Milestone 3: Query Touchpoint */}
                  <div style={{ position: "relative", marginBottom: c.isCurrent ? 0 : 12 }}>
                    <div style={{
                      position: "absolute",
                      left: -17,
                      top: 2,
                      width: 10,
                      height: 10,
                      borderRadius: "50%",
                      background: "#8b5cf6",
                      border: "2px solid #ffffff",
                      boxShadow: "0 0 0 1.5px #8b5cf6",
                    }} />
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 6 }}>
                      <div>
                        <div style={{ fontSize: 11.5, fontWeight: 700, color: "#5b21b6" }}>
                          ⚡ Athena Query & Lineage Activity
                        </div>
                        <div style={{ fontSize: 10.5, color: "#64748b", marginTop: 1 }}>
                          Monitored by Athena query executions & lineage parser
                        </div>
                      </div>
                      <span style={{ fontSize: 10, color: "#6366f1", background: "#eef2ff", padding: "1px 6px", borderRadius: 4, fontWeight: 700, border: "1px solid #c7d2fe" }}>
                        Live Tracking
                      </span>
                    </div>
                  </div>
                </div>

                {/* Footer Attribution */}
                <div style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  marginTop: 8,
                  paddingTop: 6,
                  borderTop: "1px dashed #e2e8f0",
                  fontSize: 10.5,
                  color: "#64748b"
                }}>
                  <span>Initial Added: <strong style={{ color: "#0f172a" }}>{formatDateShort(c.addedAt)}</strong></span>
                  <span>Owner / Modifier: <strong style={{ color: "#4f46e5" }}>👤 {c.addedBy || owner}</strong></span>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* 3. CHRONOLOGICAL EVENT AUDIT LOG */}
      {viewMode === "milestones" && (
        <div style={{ position: "relative", paddingLeft: 18, maxHeight: 460, overflowY: "auto" }}>
          <div style={{ position: "absolute", left: 7, top: 10, bottom: 10, width: 2, background: "linear-gradient(180deg, #3b82f6, #94a3b8)", borderRadius: 2 }} />

          {events.length === 0 ? (
            <div style={{ padding: "12px", background: "#f8fafc", borderRadius: 8, border: "1px solid #e2e8f0", fontSize: 12, color: "#64748b" }}>
              Initial table creation on <strong>{formatDateFull(tableCreatedAt)}</strong> registered columns:
              <div style={{ display: "flex", gap: 4, flexWrap: "wrap", marginTop: 6 }}>
                {columns.map(col => (
                  <span key={col.name} style={{ fontSize: 11, padding: "2px 7px", borderRadius: 4, background: "#dcfce7", color: "#15803d", fontWeight: 700, border: "1px solid #bbf7d0" }}>
                    +{col.name} ({col.type})
                  </span>
                ))}
              </div>
            </div>
          ) : (
            events.map((ev, idx) => {
              const rawUser = ev.username;
              const user = rawUser && rawUser.toLowerCase() !== "root" && rawUser.toLowerCase() !== "user" ? rawUser : owner;
              return (
                <div key={idx} style={{ position: "relative", marginBottom: 14 }}>
                  <div
                    style={{
                      position: "absolute", left: -16, top: 3, width: 12, height: 12, borderRadius: "50%",
                      background: ev.added?.length ? "#10b981" : "#ef4444",
                      border: "2px solid #ffffff",
                      boxShadow: "0 0 0 1px #cbd5e1",
                    }}
                  />

                  <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 4 }}>
                    <span style={{ fontSize: 11.5, color: "#64748b", fontWeight: 600 }}>
                      {formatDateFull(ev.timestamp)}
                    </span>
                    <span style={{ fontSize: 10.5, color: "#6366f1", background: "#eef2ff", padding: "1px 7px", borderRadius: 12, fontWeight: 700, border: "1px solid #c7d2fe" }}>
                      👤 {user}
                    </span>
                  </div>

                  <div style={{ background: "#f8fafc", border: "1px solid #e2e8f0", borderRadius: 8, padding: "8px 10px" }}>
                    {ev.added && ev.added.length > 0 && (
                      <div style={{ display: "flex", gap: 4, flexWrap: "wrap", alignItems: "center" }}>
                        <span style={{ fontSize: 10.5, color: "#047857", fontWeight: 800 }}>+ ADDED COLUMNS:</span>
                        {ev.added.map(c => (
                          <span key={c} style={{ fontSize: 11, padding: "1px 6px", borderRadius: 4, background: "#dcfce7", color: "#15803d", fontWeight: 700 }}>
                            {c}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>
      )}

    </div>
  );
}
