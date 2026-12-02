import { useState } from "react";
import { useRouter } from "next/router";

export default function Home() {
  const [database, setDatabase] = useState("analytics");
  const [table, setTable] = useState("sales_summary");
  const router = useRouter();

  return (
    <main style={{ padding: 40, fontFamily: "sans-serif" }}>
      <h1>AWS Data Lineage Platform</h1>
      <p>
        <a href="/dashboard">Open the full dashboard →</a> (database/table
        browser, refresh log, lineage graph, timeline)
      </p>
      <p>Or jump straight to one table's lineage:</p>
      <div style={{ display: "flex", gap: 8 }}>
        <input value={database} onChange={(e) => setDatabase(e.target.value)} placeholder="database" />
        <input value={table} onChange={(e) => setTable(e.target.value)} placeholder="table" />
        <button onClick={() => router.push(`/lineage/${database}/${table}`)}>View Lineage</button>
      </div>
    </main>
  );
}
