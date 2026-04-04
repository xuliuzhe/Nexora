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

interface AgentInfoRow {
  name: string;
  description: string;
  model: string;
  tools: string[];
}

export function SettingsPage() {
  const [settings, setSettings] = useState<SettingsData | null>(null);
  const [tools, setTools] = useState<ToolInfo[]>([]);
  const [agents, setAgents] = useState<AgentInfoRow[]>([]);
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
    return <div className="p-8 text-black/40 text-sm font-bold">Loading settings...</div>;
  }

  if (error) {
    return <div className="p-8 text-error text-sm font-bold">Failed to load settings: {error}</div>;
  }

  return (
    <div className="flex-1 overflow-y-auto p-8 max-w-[900px]">
      <h1 className="font-headline font-black text-xl uppercase tracking-tight mb-6">Settings</h1>

      {settings && (
        <Section title="System">
          <InfoRow label="Version" value={settings.version} />
          <InfoRow label="Mode" value={settings.mode} />
        </Section>
      )}

      <Section title="LLM Configuration">
        {settings?.cheap ? (
          <div className="mb-4">
            <div className="text-xs font-black uppercase text-primary mb-1">Cheap (Router)</div>
            <InfoRow label="Provider" value={settings.cheap.provider} />
            <InfoRow label="Model" value={settings.cheap.model} />
            {settings.cheap.baseUrl && <InfoRow label="Base URL" value={settings.cheap.baseUrl} />}
          </div>
        ) : (
          <div className="text-black/40 text-xs">Cheap LLM not configured</div>
        )}
        {settings?.expensive ? (
          <div>
            <div className="text-xs font-black uppercase text-primary mb-1">Expensive (Executor)</div>
            <InfoRow label="Provider" value={settings.expensive.provider} />
            <InfoRow label="Model" value={settings.expensive.model} />
            {settings.expensive.baseUrl && <InfoRow label="Base URL" value={settings.expensive.baseUrl} />}
          </div>
        ) : (
          <div className="text-black/40 text-xs">Expensive LLM not configured</div>
        )}
      </Section>

      <Section title={`Registered Tools (${tools.length})`}>
        {tools.length === 0 ? (
          <div className="text-black/40 text-xs">No tools registered</div>
        ) : (
          <table className="w-full text-xs">
            <thead>
              <tr>
                <Th>Name</Th>
                <Th>Description</Th>
                <Th>Read-only</Th>
                <Th>Danger</Th>
              </tr>
            </thead>
            <tbody>
              {tools.map((tool) => (
                <tr key={tool.name} className="border-b border-black/10">
                  <td className="p-2">
                    <code className="font-mono text-[11px] bg-surface-high px-1 border border-black">
                      {tool.name}
                    </code>
                  </td>
                  <td className="p-2">{tool.description}</td>
                  <td className="p-2">{tool.isReadOnly ? "Yes" : "No"}</td>
                  <td className="p-2">
                    <DangerBadge level={tool.dangerLevel} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Section>

      <Section title={`Loaded Agents (${agents.length})`}>
        {agents.length === 0 ? (
          <div className="text-black/40 text-xs">No agents loaded</div>
        ) : (
          <table className="w-full text-xs">
            <thead>
              <tr>
                <Th>Name</Th>
                <Th>Description</Th>
                <Th>Model</Th>
                <Th>Tools</Th>
              </tr>
            </thead>
            <tbody>
              {agents.map((agent) => (
                <tr key={agent.name} className="border-b border-black/10">
                  <td className="p-2">
                    <code className="font-mono text-[11px] bg-surface-high px-1 border border-black">
                      {agent.name}
                    </code>
                  </td>
                  <td className="p-2">{agent.description}</td>
                  <td className="p-2">
                    <ModelBadge model={agent.model} />
                  </td>
                  <td className="p-2">{agent.tools.join(", ") || "\u2014"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Section>
    </div>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="mb-7 bg-white border-2 border-black p-5">
      <h2 className="font-headline font-black text-sm uppercase tracking-tight mb-3">{title}</h2>
      {children}
    </div>
  );
}

function Th({ children }: { children: React.ReactNode }) {
  return (
    <th className="text-left p-2 border-b-2 border-black text-black/40 font-black uppercase text-[10px] tracking-wider">
      {children}
    </th>
  );
}

function InfoRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex gap-3 mb-1.5 text-xs leading-relaxed">
      <span className="text-black/40 min-w-[100px] font-bold uppercase">{label}:</span>
      <span className="text-on-surface">{value}</span>
    </div>
  );
}

function DangerBadge({ level }: { level: string }) {
  const styles: Record<string, string> = {
    safe: "bg-tertiary-container text-black",
    normal: "bg-primary-container text-black",
    dangerous: "bg-secondary-container text-black",
  };
  return (
    <span
      className={`px-2 py-0.5 border border-black text-[10px] font-black uppercase ${styles[level] ?? styles.normal}`}
    >
      {level}
    </span>
  );
}

function ModelBadge({ model }: { model: string }) {
  const isExpensive = model === "expensive";
  return (
    <span
      className={`px-2 py-0.5 border border-black text-[10px] font-black uppercase ${isExpensive ? "bg-primary-container" : "bg-surface-high"}`}
    >
      {model}
    </span>
  );
}
