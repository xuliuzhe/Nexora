import { useCallback, useEffect, useState } from "react";
import { useParams } from "react-router";
import { useApp } from "../../App";
import { MessageInput } from "../../components/chat/MessageInput";
import { MessageList } from "../../components/chat/MessageList";
import { api, apiPost } from "../../hooks/api";
import { useMessages } from "../../hooks/useMessages";
import { toMessageData } from "../../utils/toMessageData";
import { AgentConfigEditor } from "./AgentConfigEditor";
import { AgentInstructionsEditor } from "./AgentInstructionsEditor";
import { AgentMemoryManager } from "./AgentMemoryManager";

export interface AgentDetail {
  dirName: string;
  config: {
    name: string;
    displayName?: string;
    description: string;
    skills: string[];
    model: "cheap" | "standard" | "expensive";
    tools?: string[];
  };
  instructions: string;
  memory: string;
}

type Tab = "chat" | "config" | "instructions" | "memory";

const tabs: { key: Tab; label: string }[] = [
  { key: "chat", label: "CHAT" },
  { key: "config", label: "CONFIG" },
  { key: "instructions", label: "指令" },
  { key: "memory", label: "MEMORY" },
];

export function AgentPage() {
  const { agentName } = useParams<{ agentName: string }>();
  const { onWS, agents } = useApp();
  const [detail, setDetail] = useState<AgentDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState<Tab>("chat");
  const [dmChannelId, setDmChannelId] = useState<string>();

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

  // Ensure DM channel exists on mount
  useEffect(() => {
    if (!agentName) return;
    apiPost<{ channelId: string }>(`/agents/${agentName}/ensure-dm`, {}).then(
      (res) => setDmChannelId(res.channelId),
      (err) => console.error("Failed to ensure DM channel:", err),
    );
  }, [agentName]);

  useEffect(() => {
    fetchDetail();
  }, [fetchDetail]);

  // Messages for the DM channel
  const {
    messages: rawMessages,
    loading: msgsLoading,
    sendMessage,
    handleWS: msgWS,
  } = useMessages(dmChannelId);

  // Wire WS handler
  useEffect(() => onWS(msgWS), [onWS, msgWS]);

  const handleSend = useCallback(
    async (content: string, asTask: boolean) => {
      await sendMessage(content, asTask);
    },
    [sendMessage],
  );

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

  const messages = rawMessages.map(toMessageData);

  const agentStatus = agents.find((a) => a.dirName === agentName)?.status ?? "idle";

  return (
    <div className="flex-1 flex flex-col min-h-0 overflow-hidden">
      {/* Header */}
      <div className="thick-border-b px-6 py-4 flex items-center gap-4 shrink-0">
        <div
          className={`w-3 h-3 border border-black ${
            agentStatus === "busy" ? "bg-orange-400 animate-pulse" : "bg-green-400"
          }`}
        />
        <h1 className="font-black text-xl uppercase tracking-tight">
          {detail.config.displayName || detail.config.name}
        </h1>
        <span className="text-xs font-bold opacity-50 uppercase">
          [{detail.config.model}]
        </span>
        {detail.config.description && (
          <span className="text-sm opacity-60 truncate flex-1">
            {detail.config.description}
          </span>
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
      {tab === "chat" ? (
        <div className="flex-1 flex flex-col min-h-0">
          {msgsLoading ? (
            <div className="flex-1 flex items-center justify-center text-sm opacity-50">
              加载消息...
            </div>
          ) : (
            <MessageList messages={messages} />
          )}
          <MessageInput
            channelName={detail.config.name}
            members={[]}
            onSend={handleSend}
          />
        </div>
      ) : (
        <div className="flex-1 overflow-y-auto min-h-0">
          {tab === "config" && (
            <AgentConfigEditor agent={detail} onSaved={fetchDetail} />
          )}

          {tab === "instructions" && (
            <AgentInstructionsEditor agentName={detail.dirName} />
          )}

          {tab === "memory" && (
            <div className="h-full">
              <AgentMemoryManager agentName={detail.dirName} />
            </div>
          )}
        </div>
      )}
    </div>
  );
}
