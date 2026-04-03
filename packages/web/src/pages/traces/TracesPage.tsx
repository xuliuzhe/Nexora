import { useState, useEffect } from "react";

interface TraceMeta {
  runId: string;
  workflowId: string;
  status: string;
  totalDurationMs: number;
  totalCost: number;
  timestamp: string;
}

interface TraceStep {
  stepName: string;
  status: string;
  output: string;
  error?: string;
  durationMs: number;
  cost: number;
}

interface TraceEntry {
  meta: TraceMeta;
  steps: TraceStep[];
}

export function TracesPage() {
  const [traces, setTraces] = useState<TraceEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [expandedId, setExpandedId] = useState<string | null>(null);

  useEffect(() => {
    async function fetchTraces() {
      setLoading(true);
      setError(null);
      try {
        const res = await fetch("/api/traces");
        if (res.ok) {
          setTraces(await res.json());
        } else {
          setError(`HTTP ${res.status}`);
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : String(err));
      } finally {
        setLoading(false);
      }
    }
    fetchTraces();
  }, []);

  if (loading) {
    return (
      <div style={{ padding: 32, color: "#888", fontSize: 15 }}>
        Loading traces...
      </div>
    );
  }

  if (error) {
    return (
      <div style={{ padding: 32, color: "#cc0000", fontSize: 15 }}>
        Failed to load traces: {error}
      </div>
    );
  }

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
        Traces
      </h1>

      {traces.length === 0 ? (
        <div
          style={{
            padding: 40,
            textAlign: "center",
            color: "#888",
            fontSize: 15,
            backgroundColor: "#fff",
            borderRadius: 8,
            border: "1px solid #e0e0e0",
          }}
        >
          暂无追踪日志
        </div>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          {traces.map((trace) => {
            const isExpanded = expandedId === trace.meta.runId;
            return (
              <div
                key={trace.meta.runId}
                style={{
                  backgroundColor: "#fff",
                  borderRadius: 8,
                  border: "1px solid #e0e0e0",
                  overflow: "hidden",
                }}
              >
                {/* Header row */}
                <div
                  onClick={() =>
                    setExpandedId(isExpanded ? null : trace.meta.runId)
                  }
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 16,
                    padding: "14px 20px",
                    cursor: "pointer",
                    userSelect: "none",
                  }}
                >
                  <span style={{ fontSize: 12, color: "#888" }}>
                    {isExpanded ? "\u25BC" : "\u25B6"}
                  </span>
                  <span style={{ fontSize: 13, color: "#888", minWidth: 160 }}>
                    {new Date(trace.meta.timestamp).toLocaleString()}
                  </span>
                  <span style={{ fontSize: 13, fontWeight: 500, flex: 1 }}>
                    {trace.meta.workflowId}
                  </span>
                  <StatusBadge status={trace.meta.status} />
                  <span style={{ fontSize: 12, color: "#666", minWidth: 80 }}>
                    {(trace.meta.totalDurationMs / 1000).toFixed(1)}s
                  </span>
                  <span style={{ fontSize: 12, color: "#666", minWidth: 60 }}>
                    ${trace.meta.totalCost.toFixed(4)}
                  </span>
                </div>

                {/* Expanded detail */}
                {isExpanded && trace.steps.length > 0 && (
                  <div
                    style={{
                      borderTop: "1px solid #f0f0f0",
                      padding: "12px 20px 16px 48px",
                    }}
                  >
                    <table
                      style={{
                        width: "100%",
                        borderCollapse: "collapse",
                        fontSize: 13,
                      }}
                    >
                      <thead>
                        <tr>
                          <th style={thStyle}>Step</th>
                          <th style={thStyle}>Status</th>
                          <th style={thStyle}>Duration</th>
                          <th style={thStyle}>Cost</th>
                          <th style={thStyle}>Output</th>
                        </tr>
                      </thead>
                      <tbody>
                        {trace.steps.map((step, idx) => (
                          <tr key={idx}>
                            <td style={tdStyle}>{step.stepName}</td>
                            <td style={tdStyle}>
                              <StatusBadge status={step.status} />
                            </td>
                            <td style={tdStyle}>
                              {(step.durationMs / 1000).toFixed(2)}s
                            </td>
                            <td style={tdStyle}>${step.cost.toFixed(4)}</td>
                            <td
                              style={{
                                ...tdStyle,
                                maxWidth: 300,
                                overflow: "hidden",
                                textOverflow: "ellipsis",
                                whiteSpace: "nowrap",
                              }}
                            >
                              {step.error ? (
                                <span style={{ color: "#cc0000" }}>
                                  {step.error}
                                </span>
                              ) : (
                                step.output
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

/* ---------- Sub-components ---------- */

function StatusBadge({ status }: { status: string }) {
  const colors: Record<string, { bg: string; text: string }> = {
    success: { bg: "#e8f5e9", text: "#2e7d32" },
    failed: { bg: "#ffebee", text: "#c62828" },
    skipped: { bg: "#f5f5f7", text: "#888" },
    running: { bg: "#e8f0fe", text: "#0066cc" },
  };
  const c = colors[status] ?? { bg: "#f5f5f7", text: "#666" };
  return (
    <span
      style={{
        backgroundColor: c.bg,
        color: c.text,
        padding: "2px 8px",
        borderRadius: 4,
        fontSize: 11,
        fontWeight: 600,
      }}
    >
      {status}
    </span>
  );
}

/* ---------- Styles ---------- */

const thStyle: React.CSSProperties = {
  textAlign: "left",
  padding: "6px 10px",
  borderBottom: "1px solid #e0e0e0",
  color: "#666",
  fontWeight: 600,
  fontSize: 11,
  textTransform: "uppercase",
  letterSpacing: "0.5px",
};

const tdStyle: React.CSSProperties = {
  padding: "6px 10px",
  borderBottom: "1px solid #f0f0f0",
  verticalAlign: "top",
};
