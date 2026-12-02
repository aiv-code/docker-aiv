import { useEffect, useState } from "react";
import { useRouter } from "next/router";
import LineageGraph from "../../../components/LineageGraph";

const API_BASE = process.env.NEXT_PUBLIC_API_BASE_URL || "http://localhost:8000";

export default function LineagePage() {
  const router = useRouter();
  const { database, table } = router.query;
  const [data, setData] = useState<any>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!database || !table) return;
    fetch(`${API_BASE}/impact/${database}/${table}`)
      .then((r) => {
        if (!r.ok) throw new Error(`API error ${r.status}`);
        return r.json();
      })
      .then(setData)
      .catch((e) => setError(e.message));
  }, [database, table]);

  return (
    <main style={{ padding: 40, fontFamily: "sans-serif" }}>
      <h1>{database}.{table}</h1>
      {error && <p style={{ color: "red" }}>{error}</p>}
      {!data && !error && <p>Loading lineage…</p>}
      {data && (
        <>
          <LineageGraph
            centerLabel={data.table || `${database}.${table}`}
            upstream={data.upstream || []}
            downstream={data.downstream || []}
          />
          <h3>Dependent queries</h3>
          {(!data.dependent_queries && !data.downstream_queries) || (data.dependent_queries || data.downstream_queries).length === 0 ? (
            <p style={{ color: "#64748b" }}>No dependent queries found.</p>
          ) : (
            <ul>
              {(data.dependent_queries || data.downstream_queries).map((q: any) => {
                const qid = typeof q === "string" ? q : q.query_id;
                return (
                  <li key={qid}>
                    <code>{qid}</code> {typeof q === "object" && q.user ? `— by ${q.user}` : ""}
                  </li>
                );
              })}
            </ul>
          )}
        </>
      )}
    </main>
  );
}
