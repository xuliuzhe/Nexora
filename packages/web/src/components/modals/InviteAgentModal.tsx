import { useState } from "react";
import { apiPost } from "../../hooks/api";
import type { AgentInfo } from "../../hooks/useAgents";

interface Props {
  channelId: string;
  agents: AgentInfo[];
  currentMembers: string[];
  onClose: () => void;
  onUpdated: () => void;
}

export function InviteAgentModal({
  channelId,
  agents,
  currentMembers,
  onClose,
  onUpdated,
}: Props) {
  const available = agents.filter((a) => !currentMembers.includes(a.dirName));
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function toggle(dirName: string) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(dirName)) next.delete(dirName);
      else next.add(dirName);
      return next;
    });
  }

  async function handleInvite() {
    if (selected.size === 0) return;
    setLoading(true);
    setError(null);
    try {
      for (const agentName of selected) {
        await apiPost(`/channels/${channelId}/members`, { agentName });
      }
      onUpdated();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Invite failed");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="fixed inset-0 bg-black/20 backdrop-blur-sm flex items-center justify-center z-50">
      <div className="w-full max-w-md bg-white thick-border comic-shadow flex flex-col max-h-[80vh]">
        {/* Header */}
        <div className="thick-border-b px-6 py-4 flex justify-between items-center shrink-0">
          <h2 className="text-xl font-black uppercase tracking-tight">
            邀请 Agent
          </h2>
          <button onClick={onClose} className="thick-border p-1 hover:bg-red-100">
            <span className="material-symbols-outlined">close</span>
          </button>
        </div>

        {/* Agent List */}
        <div className="flex-1 overflow-y-auto p-4 space-y-2">
          {available.length === 0 && (
            <div className="text-sm opacity-50 text-center py-8">
              所有 Agent 已在频道中
            </div>
          )}
          {available.map((agent) => (
            <label
              key={agent.dirName}
              className="flex items-center gap-3 p-3 thick-border cursor-pointer hover:bg-black/5"
            >
              <input
                type="checkbox"
                checked={selected.has(agent.dirName)}
                onChange={() => toggle(agent.dirName)}
                className="w-4 h-4 border-2 border-black"
              />
              <div className="flex-1 min-w-0">
                <div className="font-bold text-sm">{agent.displayName || agent.name}</div>
                {agent.description && (
                  <div className="text-xs opacity-60 truncate">
                    {agent.description}
                  </div>
                )}
              </div>
              <span className="text-[10px] font-mono opacity-40 shrink-0">
                {agent.model}
              </span>
            </label>
          ))}
        </div>

        {error && (
          <div className="mx-4 mb-2 thick-border p-3 bg-red-50 text-red-700 text-xs font-bold">
            ERROR: {error}
          </div>
        )}

        {/* Footer */}
        <div className="p-4 thick-border-t flex justify-end gap-3 shrink-0">
          <button
            onClick={onClose}
            className="thick-border px-5 py-2 font-bold text-sm hover:bg-black/5"
          >
            取消
          </button>
          <button
            onClick={handleInvite}
            disabled={loading || selected.size === 0}
            className="thick-border px-6 py-2 font-black text-sm bg-send-bg comic-shadow
              active:translate-x-0.5 active:translate-y-0.5 active:shadow-none
              disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {loading ? "邀请中..." : `邀请 (${selected.size})`}
          </button>
        </div>
      </div>
    </div>
  );
}
