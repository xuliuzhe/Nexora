import { useCallback, useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router";
import { useApp } from "../../App";
import { api } from "../../hooks/api";
import { AgentConfigEditor } from "./AgentConfigEditor";
import { AgentMemoryManager } from "./AgentMemoryManager";
import { AgentWorkspaceViewer } from "./AgentWorkspaceViewer";

export interface AgentDetail {
  name: string;
  description: string;
  model: "cheap" | "expensive";
  autoUpgrade: boolean;
  tools: string[];
  memoryScope: "global" | "project" | "own";
  systemPrompt?: string;
  maxToolRounds: number;
  maxDepth: number;
  status: "online" | "busy" | "offline";
}

type Tab = "chat" | "config" | "memory" | "files";

const tabs: { key: Tab; label: string }[] = [
  { key: "chat", label: "CHAT" },
  { key: "config", label: "CONFIG" },
  { key: "memory", label: "MEMORY" },
  { key: "files", label: "FILES" },
];

const STATUS_COLOR: Record<string, string> = {
  online: "bg-green-400",
  busy: "bg-yellow-400",
  offline: "bg-zinc-400",
};

export function AgentPage() {
  const { agentName } = useParams<{ agentName: string }>();
  const navigate = useNavigate();
  const { channels } = useApp();
  const [detail, setDetail] = useState<AgentDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState<Tab>("config");

  const fetchDetail = useCallback(async () => {
    if (!agentName) return;
    setLoading(true);
    try {
      const data = await api<AgentDetail>(`/agents/${agentName}`);
      setDetail(data);
    } catch (err) {
      console.error("Failed to fetch agent:", err);
    } finally {
      setLoading(false);
    }
  }, [agentName]);

  useEffect(() => {
    fetchDetail();
  }, [fetchDetail]);

  if (loading) {
    return (
      <div className="flex-1 flex items-center justify-center text-sm opacity-50">
        Loading agent...
      </div>
    );
  }

  if (!detail) {
    return (
      <div className="flex-1 flex items-center justify-center text-sm opacity-50">
        Agent not found.
      </div>
    );
  }

  const dmChannel = channels.find(
    (c) => c.type === "dm" && (c.name === `DM:${detail.name}` || c.members.includes(detail.name)),
  );

  return (
    <div className="flex-1 flex flex-col min-h-0 overflow-hidden">
      {/* Header */}
      <div className="thick-border-b px-6 py-4 flex items-center gap-4 shrink-0">
        <div className={`w-3 h-3 border border-black ${STATUS_COLOR[detail.status] ?? "bg-zinc-400"}`} />
        <h1 className="font-black text-xl uppercase tracking-tight">{detail.name}</h1>
        <span className="text-xs font-bold opacity-50 uppercase">
          [{detail.model}]
        </span>
        {detail.description && (
          <span className="text-sm opacity-60 truncate flex-1">{detail.description}</span>
        )}
      </div>

      {/* Tabs */}
      <div className="flex thick-border-b shrink-0">
        {tabs.map((t) => (
          <button
            key={t.key}
            onClick={() => setTab(t.key)}
            className={`px-6 py-3 font-black text-xs uppercase tracking-wider ${
              tab === t.key ? "bg-black text-white" : "hover:bg-black/5"
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* Tab content */}
      <div className="flex-1 overflow-y-auto min-h-0">
        {tab === "chat" && (
          <div className="p-8 flex flex-col items-start gap-4">
            <p className="text-sm font-medium opacity-70">
              通过 DM 频道与 <span className="font-black">{detail.name}</span> 对话：
            </p>
            {dmChannel ? (
              <button
                onClick={() => navigate(`/channel/${dmChannel.id}`)}
                className="thick-border px-6 py-3 font-black uppercase tracking-wider text-sm bg-send-bg comic-shadow active:translate-x-0.5 active:translate-y-0.5 active:shadow-none"
              >
                OPEN DM CHANNEL #{dmChannel.name}
              </button>
            ) : (
              <div className="flex flex-col gap-3">
                <p className="text-sm opacity-50">还没有与此 Agent 的 DM 频道。</p>
                <button
                  onClick={() => navigate("/")}
                  className="thick-border px-6 py-3 font-black uppercase tracking-wider text-sm hover:bg-black/5"
                >
                  ← CREATE DM FROM SIDEBAR
                </button>
              </div>
            )}
          </div>
        )}

        {tab === "config" && (
          <AgentConfigEditor agent={detail} onSaved={fetchDetail} />
        )}

        {tab === "memory" && (
          <div className="h-full">
            <AgentMemoryManager agentName={detail.name} memoryScope={detail.memoryScope} />
          </div>
        )}

        {tab === "files" && (
          <div className="h-full">
            <AgentWorkspaceViewer agentName={detail.name} />
          </div>
        )}
      </div>
    </div>
  );
}
