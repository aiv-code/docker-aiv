import { useEffect, useState } from "react";

interface TimelineEvent {
  SK: string;
  timestamp: string;
  change_type?: string;
  detail?: any;
  added?: string[];
  removed?: string[];
  type_changed?: string[];
  old_columns?: any[];
  new_columns?: any[];
}

interface Props {
  apiBase: string;
  database: string;
  table: string;
  onTimeSelect: (isoTimestamp: string | null) => void;
}

function describeEvent(e: TimelineEvent): { label: string; color: string } {
  if (e.SK.startsWith("SCHEMA#")) {
    const parts: string[] = [];
    if (e.added?.length) parts.push(`+${e.added.join(", +")}`);
    if (e.removed?.length) parts.push(`-${e.removed.join(", -")}`);
    if (e.type_changed?.length) parts.push(`type: ${e.type_changed.join(", ")}`);
    return { label: `Schema changed ${parts.length ? "(" + parts.join(" | ") + ")" : ""}`, color: "#2563eb" };
  }
  const type = e.change_type || "CHANGE";
  const colors: Record<string, string> = {
    CREATE_TABLE: "#16a34a",
    DELETE_TABLE: "#dc2626",
    LOCATION_CHANGED: "#d97706",
    OWNER_CHANGED: "#d97706",
  };
  return { label: type.replace(/_/g, " "), color: colors[type] || "#6b7280" };
}

export default function Timeline({ apiBase, database, table, onTimeSelect }: Props) {
  const [events, setEvents] = useState<TimelineEvent[]>([]);
  const [selectedIdx, setSelectedIdx] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setLoading(true);
    setSelectedIdx(null);
    onTimeSelect(null);
    fetch(`${apiBase}/history/${database}/${table}`)
      .then((r) => r.json())
      .then((data) => setEvents((data.timeline || []).slice().reverse())) // newest first
      .finally(() => setLoading(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [apiBase, database, table]);

  function select(idx: number) {
    const newIdx = selectedIdx === idx ? null : idx;
    setSelectedIdx(newIdx);
    onTimeSelect(newIdx === null ? null : events[newIdx].timestamp);
  }

  return (
    <div style={{ fontFamily: "sans-serif", fontSize: 13 }}>
      <h4 style={{ margin: "0 0 10px 0", fontSize: 13, color: "#6b7280", textTransform: "uppercase", letterSpacing: 0.5 }}>
        Timeline — {database}.{table}
      </h4>
      {loading && <p style={{ color: "#9ca3af" }}>Loading…</p>}
      {!loading && events.length === 0 && <p style={{ color: "#9ca3af" }}>No recorded changes yet.</p>}
      <div style={{ maxHeight: 380, overflowY: "auto", paddingRight: 4 }}>
        {events.map((e, i) => {
          const { label, color } = describeEvent(e);
          const isSelected = selectedIdx === i;
          return (
            <div
              key={e.SK + i}
              onClick={() => select(i)}
              style={{
                display: "flex", gap: 10, cursor: "pointer",
                padding: "8px 6px", borderRadius: 6,
                background: isSelected ? "#eff6ff" : "transparent",
                borderLeft: `3px solid ${color}`,
                marginBottom: 4,
              }}
            >
              <div style={{ flex: 1 }}>
                <div style={{ fontWeight: 500 }}>{label}</div>
                <div style={{ color: "#9ca3af", fontSize: 11 }}>
                  {new Date(e.timestamp).toLocaleString()}
                </div>
                {isSelected && e.SK.startsWith("SCHEMA#") && (
                  <div style={{ marginTop: 6, fontSize: 12 }}>
                    <div style={{ color: "#6b7280" }}>Before: {(e.old_columns || []).map((c: any) => c.name).join(", ") || "(none)"}</div>
                    <div style={{ color: "#6b7280" }}>After: {(e.new_columns || []).map((c: any) => c.name).join(", ")}</div>
                  </div>
                )}
                {isSelected && e.detail && Object.keys(e.detail).length > 0 && (
                  <pre style={{ marginTop: 6, fontSize: 11, background: "#f9fafb", padding: 6, borderRadius: 4 }}>
                    {JSON.stringify(e.detail, null, 2)}
                  </pre>
                )}
              </div>
            </div>
          );
        })}
      </div>
      {selectedIdx !== null && (
        <button
          onClick={() => select(selectedIdx)}
          style={{ marginTop: 10, fontSize: 12, color: "#6b7280", background: "none", border: "1px solid #e5e7eb", borderRadius: 6, padding: "4px 10px", cursor: "pointer" }}
        >
          Clear time selection
        </button>
      )}
    </div>
  );
}
