import { useState, useEffect } from "react";

interface WorkflowInfo {
  id: string;
  name: string;
  project?: string;
  stepsCount: number;
  triggers: string[];
}

export function WorkflowsPage() {
  const [workflows, setWorkflows] = useState<WorkflowInfo[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    async function fetchWorkflows() {
      setLoading(true);
      setError(null);
      try {
        const res = await fetch("/api/workflows");
        if (res.ok) {
          setWorkflows(await res.json());
        } else {
          setError(`HTTP ${res.status}`);
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : String(err));
      } finally {
        setLoading(false);
      }
    }
    fetchWorkflows();
  }, []);

  if (loading) {
    return (
      <div style={{ padding: 32, color: "#888", fontSize: 15 }}>
        Loading workflows...
      </div>
    );
  }

  if (error) {
    return (
      <div style={{ padding: 32, color: "#cc0000", fontSize: 15 }}>
        Failed to load workflows: {error}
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
        Workflows
      </h1>

      {workflows.length === 0 ? (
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
          暂无工作流
        </div>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          {workflows.map((wf) => (
            <div
              key={wf.id}
              style={{
                backgroundColor: "#fff",
                borderRadius: 8,
                border: "1px solid #e0e0e0",
                padding: "18px 24px",
              }}
            >
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  marginBottom: 10,
                }}
              >
                <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
                  <span style={{ fontSize: 15, fontWeight: 600 }}>
                    {wf.name}
                  </span>
                  <code
                    style={{
                      backgroundColor: "#f5f5f7",
                      padding: "2px 6px",
                      borderRadius: 4,
                      fontSize: 11,
                      color: "#666",
                      fontFamily: "monospace",
                    }}
                  >
                    {wf.id}
                  </code>
                </div>
                {wf.project && (
                  <span
                    style={{
                      fontSize: 12,
                      color: "#0066cc",
                      backgroundColor: "#e8f0fe",
                      padding: "2px 10px",
                      borderRadius: 4,
                      fontWeight: 500,
                    }}
                  >
                    {wf.project}
                  </span>
                )}
              </div>

              <div
                style={{
                  display: "flex",
                  gap: 24,
                  fontSize: 13,
                  color: "#666",
                }}
              >
                <span>
                  <strong style={{ color: "#333" }}>{wf.stepsCount}</strong>{" "}
                  steps
                </span>
                <span>
                  Triggers:{" "}
                  {wf.triggers.length > 0 ? (
                    wf.triggers.map((t) => (
                      <span
                        key={t}
                        style={{
                          backgroundColor: "#f5f5f7",
                          padding: "1px 6px",
                          borderRadius: 3,
                          fontSize: 11,
                          marginLeft: 4,
                          fontFamily: "monospace",
                        }}
                      >
                        {t}
                      </span>
                    ))
                  ) : (
                    <span style={{ fontStyle: "italic" }}>none</span>
                  )}
                </span>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
