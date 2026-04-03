import { useState, useEffect, useCallback } from "react";

interface Proposal {
  id: string;
  type: "workflow" | "script" | "memory";
  status: "pending" | "approved" | "rejected";
  title: string;
  description: string;
  createdAt: string;
}

export function ProposalsPage() {
  const [proposals, setProposals] = useState<Proposal[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [actionLoading, setActionLoading] = useState<string | null>(null);

  const fetchProposals = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/proposals");
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      setProposals(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchProposals();
  }, [fetchProposals]);

  async function handleAction(id: string, action: "approve" | "reject") {
    setActionLoading(id);
    try {
      const res = await fetch(`/api/proposals/${id}/${action}`, {
        method: "POST",
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      await fetchProposals();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setActionLoading(null);
    }
  }

  if (loading) {
    return (
      <div style={{ padding: 32, color: "#888", fontSize: 15 }}>
        Loading proposals...
      </div>
    );
  }

  if (error) {
    return (
      <div style={{ padding: 32, color: "#cc0000", fontSize: 15 }}>
        Failed to load proposals: {error}
      </div>
    );
  }

  return (
    <div
      style={{
        flex: 1,
        overflowY: "auto",
        padding: "32px 40px",
        maxWidth: 900,
      }}
    >
      <h1 style={{ fontSize: 22, fontWeight: 700, marginBottom: 24 }}>
        Proposals
      </h1>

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
          Settlement Proposals ({proposals.length})
        </h2>

        {proposals.length === 0 ? (
          <div style={{ color: "#888", fontSize: 13 }}>No proposals yet</div>
        ) : (
          <table style={tableStyle}>
            <thead>
              <tr>
                <th style={thStyle}>Title</th>
                <th style={thStyle}>Type</th>
                <th style={thStyle}>Status</th>
                <th style={thStyle}>Created</th>
                <th style={thStyle}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {proposals.map((p) => (
                <tr key={p.id}>
                  <td style={tdStyle}>
                    <div style={{ fontWeight: 500 }}>{p.title}</div>
                    <div
                      style={{ fontSize: 11, color: "#888", marginTop: 2 }}
                    >
                      {p.description}
                    </div>
                  </td>
                  <td style={tdStyle}>
                    <span style={typeBadge(p.type)}>{p.type}</span>
                  </td>
                  <td style={tdStyle}>
                    <span style={statusBadge(p.status)}>{p.status}</span>
                  </td>
                  <td style={tdStyle}>
                    <span style={{ fontSize: 12, color: "#666" }}>
                      {formatDate(p.createdAt)}
                    </span>
                  </td>
                  <td style={tdStyle}>
                    {p.status === "pending" ? (
                      <div style={{ display: "flex", gap: 6 }}>
                        <button
                          style={approveButtonStyle}
                          disabled={actionLoading === p.id}
                          onClick={() => handleAction(p.id, "approve")}
                        >
                          {actionLoading === p.id ? "..." : "Approve"}
                        </button>
                        <button
                          style={rejectButtonStyle}
                          disabled={actionLoading === p.id}
                          onClick={() => handleAction(p.id, "reject")}
                        >
                          {actionLoading === p.id ? "..." : "Reject"}
                        </button>
                      </div>
                    ) : (
                      <span style={{ color: "#aaa", fontSize: 12 }}>--</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}

/* ---------- Helpers ---------- */

function formatDate(iso: string): string {
  try {
    const d = new Date(iso);
    return d.toLocaleDateString("zh-CN", {
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return iso;
  }
}

/* ---------- Styles ---------- */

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

function typeBadge(type: string): React.CSSProperties {
  const colors: Record<string, { bg: string; text: string }> = {
    workflow: { bg: "#e8f0fe", text: "#0066cc" },
    script: { bg: "#fce4ec", text: "#c62828" },
    memory: { bg: "#e8f5e9", text: "#2e7d32" },
  };
  const c = colors[type] ?? { bg: "#f5f5f7", text: "#666" };
  return {
    backgroundColor: c.bg,
    color: c.text,
    padding: "2px 8px",
    borderRadius: 4,
    fontSize: 11,
    fontWeight: 600,
  };
}

function statusBadge(status: string): React.CSSProperties {
  const colors: Record<string, { bg: string; text: string }> = {
    pending: { bg: "#fff3e0", text: "#e65100" },
    approved: { bg: "#e8f5e9", text: "#2e7d32" },
    rejected: { bg: "#ffebee", text: "#c62828" },
  };
  const c = colors[status] ?? { bg: "#f5f5f7", text: "#666" };
  return {
    backgroundColor: c.bg,
    color: c.text,
    padding: "2px 8px",
    borderRadius: 4,
    fontSize: 11,
    fontWeight: 600,
  };
}

const approveButtonStyle: React.CSSProperties = {
  padding: "4px 12px",
  fontSize: 12,
  fontWeight: 600,
  borderRadius: 4,
  border: "1px solid #2e7d32",
  backgroundColor: "#e8f5e9",
  color: "#2e7d32",
  cursor: "pointer",
};

const rejectButtonStyle: React.CSSProperties = {
  padding: "4px 12px",
  fontSize: 12,
  fontWeight: 600,
  borderRadius: 4,
  border: "1px solid #c62828",
  backgroundColor: "#ffebee",
  color: "#c62828",
  cursor: "pointer",
};
