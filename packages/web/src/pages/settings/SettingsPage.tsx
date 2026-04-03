import { useState, useEffect } from "react";

interface LLMInfo {
  provider: string;
  model: string;
  baseUrl?: string;
}

interface SettingsData {
  version: string;
  mode: string;
  cheap?: LLMInfo;
  expensive?: LLMInfo;
}

interface ToolInfo {
  name: string;
  description: string;
  isReadOnly: boolean;
  dangerLevel: string;
}

interface AgentInfo {
  name: string;
  description: string;
  model: string;
  tools: string[];
}

export function SettingsPage() {
  const [settings, setSettings] = useState<SettingsData | null>(null);
  const [tools, setTools] = useState<ToolInfo[]>([]);
  const [agents, setAgents] = useState<AgentInfo[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    async function fetchAll() {
      setLoading(true);
      setError(null);
      try {
        const [settingsRes, toolsRes, agentsRes] = await Promise.all([
          fetch("/api/settings"),
          fetch("/api/tools"),
          fetch("/api/agents"),
        ]);
        if (settingsRes.ok) setSettings(await settingsRes.json());
        if (toolsRes.ok) setTools(await toolsRes.json());
        if (agentsRes.ok) setAgents(await agentsRes.json());
      } catch (err) {
        setError(err instanceof Error ? err.message : String(err));
      } finally {
        setLoading(false);
      }
    }
    fetchAll();
  }, []);

  if (loading) {
    return (
      <div style={{ padding: 32, color: "#888", fontSize: 15 }}>
        Loading settings...
      </div>
    );
  }

  if (error) {
    return (
      <div style={{ padding: 32, color: "#cc0000", fontSize: 15 }}>
        Failed to load settings: {error}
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
        Settings
      </h1>

      {/* System info */}
      {settings && (
        <Section title="System">
          <InfoRow label="Version" value={settings.version} />
          <InfoRow label="Mode" value={settings.mode} />
        </Section>
      )}

      {/* LLM Config */}
      <Section title="LLM Configuration">
        {settings?.cheap ? (
          <div style={{ marginBottom: 16 }}>
            <div style={tierLabelStyle}>Cheap (Router)</div>
            <InfoRow label="Provider" value={settings.cheap.provider} />
            <InfoRow label="Model" value={settings.cheap.model} />
            {settings.cheap.baseUrl && (
              <InfoRow label="Base URL" value={settings.cheap.baseUrl} />
            )}
          </div>
        ) : (
          <div style={{ color: "#888", fontSize: 13 }}>
            Cheap LLM not configured
          </div>
        )}
        {settings?.expensive ? (
          <div>
            <div style={tierLabelStyle}>Expensive (Executor)</div>
            <InfoRow label="Provider" value={settings.expensive.provider} />
            <InfoRow label="Model" value={settings.expensive.model} />
            {settings.expensive.baseUrl && (
              <InfoRow label="Base URL" value={settings.expensive.baseUrl} />
            )}
          </div>
        ) : (
          <div style={{ color: "#888", fontSize: 13 }}>
            Expensive LLM not configured
          </div>
        )}
      </Section>

      {/* Tools */}
      <Section title={`Registered Tools (${tools.length})`}>
        {tools.length === 0 ? (
          <div style={{ color: "#888", fontSize: 13 }}>No tools registered</div>
        ) : (
          <table style={tableStyle}>
            <thead>
              <tr>
                <th style={thStyle}>Name</th>
                <th style={thStyle}>Description</th>
                <th style={thStyle}>Read-only</th>
                <th style={thStyle}>Danger</th>
              </tr>
            </thead>
            <tbody>
              {tools.map((tool) => (
                <tr key={tool.name}>
                  <td style={tdStyle}>
                    <code style={codeStyle}>{tool.name}</code>
                  </td>
                  <td style={tdStyle}>{tool.description}</td>
                  <td style={tdStyle}>{tool.isReadOnly ? "Yes" : "No"}</td>
                  <td style={tdStyle}>
                    <span style={dangerBadge(tool.dangerLevel)}>
                      {tool.dangerLevel}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Section>

      {/* Agents */}
      <Section title={`Loaded Agents (${agents.length})`}>
        {agents.length === 0 ? (
          <div style={{ color: "#888", fontSize: 13 }}>No agents loaded</div>
        ) : (
          <table style={tableStyle}>
            <thead>
              <tr>
                <th style={thStyle}>Name</th>
                <th style={thStyle}>Description</th>
                <th style={thStyle}>Model</th>
                <th style={thStyle}>Tools</th>
              </tr>
            </thead>
            <tbody>
              {agents.map((agent) => (
                <tr key={agent.name}>
                  <td style={tdStyle}>
                    <code style={codeStyle}>{agent.name}</code>
                  </td>
                  <td style={tdStyle}>{agent.description}</td>
                  <td style={tdStyle}>
                    <span style={modelBadge(agent.model)}>{agent.model}</span>
                  </td>
                  <td style={tdStyle}>{agent.tools.join(", ") || "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Section>
    </div>
  );
}

/* ---------- Sub-components ---------- */

function Section({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <div
      style={{
        marginBottom: 28,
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
        {title}
      </h2>
      {children}
    </div>
  );
}

function InfoRow({ label, value }: { label: string; value: string }) {
  return (
    <div
      style={{
        display: "flex",
        gap: 12,
        marginBottom: 6,
        fontSize: 13,
        lineHeight: 1.6,
      }}
    >
      <span style={{ color: "#666", minWidth: 100, fontWeight: 500 }}>
        {label}:
      </span>
      <span style={{ color: "#1d1d1f" }}>{value}</span>
    </div>
  );
}

/* ---------- Styles ---------- */

const tierLabelStyle: React.CSSProperties = {
  fontSize: 13,
  fontWeight: 600,
  color: "#0066cc",
  marginBottom: 6,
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

const codeStyle: React.CSSProperties = {
  backgroundColor: "#f5f5f7",
  padding: "2px 6px",
  borderRadius: 4,
  fontSize: 12,
  fontFamily: "monospace",
};

function dangerBadge(level: string): React.CSSProperties {
  const colors: Record<string, { bg: string; text: string }> = {
    safe: { bg: "#e8f5e9", text: "#2e7d32" },
    normal: { bg: "#fff3e0", text: "#e65100" },
    dangerous: { bg: "#ffebee", text: "#c62828" },
  };
  const c = colors[level] ?? colors.normal;
  return {
    backgroundColor: c.bg,
    color: c.text,
    padding: "2px 8px",
    borderRadius: 4,
    fontSize: 11,
    fontWeight: 600,
  };
}

function modelBadge(model: string): React.CSSProperties {
  const isExpensive = model === "expensive";
  return {
    backgroundColor: isExpensive ? "#e8f0fe" : "#f5f5f7",
    color: isExpensive ? "#0066cc" : "#666",
    padding: "2px 8px",
    borderRadius: 4,
    fontSize: 11,
    fontWeight: 600,
  };
}
