import { useState } from "react";
import { apiDelete, apiPatch } from "../../hooks/api";
import type { AgentInfo } from "../../hooks/useAgents";
import type { ChannelMeta } from "../../hooks/useChannels";

interface ChannelSettingsModalProps {
  channel: ChannelMeta;
  agents: AgentInfo[];
  onClose: () => void;
  onUpdated: () => void;
  onDeleted: () => void;
}

export function ChannelSettingsModal({
  channel,
  agents,
  onClose,
  onUpdated,
  onDeleted,
}: ChannelSettingsModalProps) {
  const [name, setName] = useState(channel.name);
  const [description, setDescription] = useState(channel.description ?? "");
  const [members, setMembers] = useState<string[]>(channel.members.filter((m) => m !== "user"));
  const [loading, setLoading] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  function toggleMember(agentName: string) {
    setMembers((prev) =>
      prev.includes(agentName) ? prev.filter((m) => m !== agentName) : [...prev, agentName],
    );
  }

  async function handleSave() {
    setLoading(true);
    try {
      await apiPatch(`/channels/${channel.id}`, {
        name: name.trim(),
        description: description.trim() || undefined,
        members: ["user", ...members],
      });
      onUpdated();
      onClose();
    } finally {
      setLoading(false);
    }
  }

  async function handleDelete() {
    setLoading(true);
    try {
      await apiDelete(`/channels/${channel.id}`);
      onDeleted();
      onClose();
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="fixed inset-0 bg-black/20 backdrop-blur-sm flex items-center justify-center z-50">
      <div className="w-full max-w-lg bg-white thick-border comic-shadow flex flex-col">
        <div className="thick-border-b px-6 py-4 flex justify-between items-center">
          <h2 className="text-xl font-black uppercase tracking-tight">CHANNEL SETTINGS</h2>
          <button onClick={onClose} className="thick-border p-1 hover:bg-red-100">
            <span className="material-symbols-outlined">close</span>
          </button>
        </div>

        <div className="p-6 space-y-5">
          <div className="flex flex-col gap-1.5">
            <label className="text-xs font-bold uppercase">CHANNEL_NAME</label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full thick-border p-3 font-bold placeholder:opacity-30 focus:border-4 outline-none"
            />
          </div>

          <div className="flex flex-col gap-1.5">
            <label className="text-xs font-bold uppercase">DESCRIPTION</label>
            <textarea
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="w-full thick-border p-3 font-medium placeholder:opacity-30 focus:border-4 outline-none resize-none"
              rows={2}
            />
          </div>

          <div className="flex flex-col gap-1.5">
            <label className="text-xs font-bold uppercase">AGENT MEMBERS</label>
            <div className="thick-border p-2 max-h-40 overflow-y-auto space-y-1">
              {agents.map((agent) => (
                <label
                  key={agent.dirName}
                  className="flex items-center gap-2 px-2 py-1 hover:bg-black/5 cursor-pointer"
                >
                  <input
                    type="checkbox"
                    checked={members.includes(agent.dirName)}
                    onChange={() => toggleMember(agent.dirName)}
                    className="border-2 border-black w-4 h-4"
                  />
                  <span className="text-sm font-medium">{agent.displayName || agent.name}</span>
                </label>
              ))}
            </div>
          </div>
        </div>

        <div className="p-6 pt-0 flex justify-between">
          {!confirmDelete ? (
            <button
              onClick={() => setConfirmDelete(true)}
              className="thick-border px-4 py-2 font-bold uppercase text-xs text-red-600 hover:bg-red-50"
            >
              DELETE CHANNEL
            </button>
          ) : (
            <div className="flex gap-2">
              <button
                onClick={handleDelete}
                disabled={loading}
                className="thick-border px-4 py-2 font-bold uppercase text-xs bg-red-500 text-white"
              >
                CONFIRM DELETE
              </button>
              <button
                onClick={() => setConfirmDelete(false)}
                className="thick-border px-4 py-2 font-bold uppercase text-xs"
              >
                CANCEL
              </button>
            </div>
          )}
          <button
            onClick={handleSave}
            disabled={loading || !name.trim()}
            className="thick-border px-8 py-3 font-black uppercase tracking-wider text-sm bg-send-bg comic-shadow active:translate-x-0.5 active:translate-y-0.5 active:shadow-none disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {loading ? "SAVING..." : "SAVE CHANGES"}
          </button>
        </div>
      </div>
    </div>
  );
}
