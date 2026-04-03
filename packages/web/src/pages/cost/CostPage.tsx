import { useState, useEffect, useCallback } from "react";

interface CostEntry {
  date: string;
  model: string;
  provider: string;
  inputTokens: number;
  outputTokens: number;
  cost: number;
  source: string;
}

interface CostSummary {
  totalCost: number;
  totalTokens: number;
  byModel: Record<string, number>;
}

function getCurrentMonth(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  return `${y}-${m}`;
}

export function CostPage() {
  const [month, setMonth] = useState(getCurrentMonth);
  const [summary, setSummary] = useState<CostSummary | null>(null);
  const [entries, setEntries] = useState<CostEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [summaryRes, entriesRes] = await Promise.all([
        fetch(`/api/cost/summary?month=${month}`),
        fetch(`/api/cost?month=${month}`),
      ]);
      if (!summaryRes.ok) throw new Error(`Summary: HTTP ${summaryRes.status}`);
      if (!entriesRes.ok) throw new Error(`Entries: HTTP ${entriesRes.status}`);
      setSummary(await summaryRes.json());
      setEntries(await entriesRes.json());
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  }, [month]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  return (
    <div
      style={{
        flex: 1,
        overflowY: "auto",
        padding: "32px 40px",
        maxWidth: 1000,
      }}
    >
      <h1 style={{ fontSize: 22, fontWeight: 700, marginBottom: 24 }}>
        Cost Tracking
      </h1>

      {/* Month selector */}
      <div style={{ marginBottom: 20, display: "flex", alignItems: "center", gap: 12 }}>
        <label style={{ fontSize: 13, fontWeight: 600, color: "#333" }}>
          Month:
        </label>
        <input
          type="month"
          value={month}
          onChange={(e) => setMonth(e.target.value)}
          style={monthInputStyle}
        />
      </div>

      {loading && (
        <div style={{ padding: 16, color: "#888", fontSize: 15 }}>
          Loading cost data...
        </div>
      )}

      {error && (
        <div style={{ padding: 16, color: "#cc0000", fontSize: 15, marginBottom: 16 }}>
          Failed to load cost data: {error}
        </div>
      )}

      {/* Summary cards */}
      {summary && !loading && (
        <div style={{ display: "flex", gap: 16, marginBottom: 24, flexWrap: "wrap" }}>
          <SummaryCard
            label="Total Cost"
            value={`$${summary.totalCost.toFixed(4)}`}
            color="#0066cc"
          />
          <SummaryCard
            label="Total Tokens"
            value={summary.totalTokens.toLocaleString()}
            color="#e65100"
          />
          {Object.entries(summary.byModel).map(([model, cost]) => (
            <SummaryCard
              key={model}
              label={model}
              value={`$${cost.toFixed(4)}`}
              color="#2e7d32"
            />
          ))}
        </div>
      )}

      {/* Detail table */}
      {!loading && (
        <div
          style={{
            backgroundColor: "#fff",
            borderRadius: 8,
            border: "1px solid #e0e0e0",
            padding: "20px 24px",
          }}
        >
          <h2
            style={{
              fontSize: 15,
              fontWeight: 600,
              marginBottom: 14,
              color: "#333",
            }}
          >
            Detail Records ({entries.length})
          </h2>

          {entries.length === 0 ? (
            <div style={{ color: "#888", fontSize: 13 }}>
              No cost records for {month}
            </div>
          ) : (
            <div style={{ overflowX: "auto" }}>
              <table style={tableStyle}>
                <thead>
                  <tr>
                    <th style={thStyle}>Date</th>
                    <th style={thStyle}>Model</th>
                    <th style={thStyle}>Provider</th>
                    <th style={thStyle}>Input Tokens</th>
                    <th style={thStyle}>Output Tokens</th>
                    <th style={thStyle}>Cost</th>
                    <th style={thStyle}>Source</th>
                  </tr>
                </thead>
                <tbody>
                  {entries.map((e, idx) => (
                    <tr key={idx}>
                      <td style={tdStyle}>{e.date}</td>
                      <td style={tdStyle}>
                        <span style={modelBadgeStyle}>{e.model}</span>
                      </td>
                      <td style={tdStyle}>{e.provider}</td>
                      <td style={tdNumStyle}>{e.inputTokens.toLocaleString()}</td>
                      <td style={tdNumStyle}>{e.outputTokens.toLocaleString()}</td>
                      <td style={tdNumStyle}>${e.cost.toFixed(4)}</td>
                      <td style={tdStyle}>
                        <code style={codeStyle}>{e.source}</code>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

/* ---------- Sub-components ---------- */

function SummaryCard({
  label,
  value,
  color,
}: {
  label: string;
  value: string;
  color: string;
}) {
  return (
    <div
      style={{
        backgroundColor: "#fff",
        borderRadius: 8,
        border: "1px solid #e0e0e0",
        padding: "16px 20px",
        minWidth: 160,
        flex: "1 1 160px",
      }}
    >
      <div style={{ fontSize: 11, color: "#888", fontWeight: 600, textTransform: "uppercase", letterSpacing: "0.5px", marginBottom: 6 }}>
        {label}
      </div>
      <div style={{ fontSize: 20, fontWeight: 700, color }}>
        {value}
      </div>
    </div>
  );
}

/* ---------- Styles ---------- */

const monthInputStyle: React.CSSProperties = {
  padding: "6px 12px",
  fontSize: 13,
  borderRadius: 6,
  border: "1px solid #d0d0d0",
  backgroundColor: "#fff",
  color: "#333",
  outline: "none",
};

const tableStyle: React.CSSProperties = {
  width: "100%",
  borderCollapse: "collapse",
  fontSize: 13,
};

const thStyle: React.CSSProperties = {
  textAlign: "left",
  padding: "8px 12px",
  borderBottom: "2px solid #e0e0e0",
  color: "#666",
  fontWeight: 600,
  fontSize: 12,
  textTransform: "uppercase",
  letterSpacing: "0.5px",
};

const tdStyle: React.CSSProperties = {
  padding: "8px 12px",
  borderBottom: "1px solid #f0f0f0",
  verticalAlign: "top",
};

const tdNumStyle: React.CSSProperties = {
  ...tdStyle,
  textAlign: "right",
  fontFamily: "monospace",
  fontSize: 12,
};

const modelBadgeStyle: React.CSSProperties = {
  backgroundColor: "#e8f0fe",
  color: "#0066cc",
  padding: "2px 8px",
  borderRadius: 4,
  fontSize: 11,
  fontWeight: 600,
};

const codeStyle: React.CSSProperties = {
  backgroundColor: "#f5f5f7",
  padding: "2px 6px",
  borderRadius: 4,
  fontSize: 12,
  fontFamily: "monospace",
};
