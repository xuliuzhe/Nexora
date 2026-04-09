import { useState } from "react";
import { apiPost } from "../../hooks/api";
import type { AgentInfo } from "../../hooks/useAgents";

interface CreateChannelModalProps {
  agents: AgentInfo[];
  onClose: () => void;
  onCreated: () => void;
}

export function CreateChannelModal({ agents, onClose, onCreated }: CreateChannelModalProps) {
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [projectDir, setProjectDir] = useState("");
  const [channelType, setChannelType] = useState<"channel" | "dm">("channel");
  const [selectedAgents, setSelectedAgents] = useState<string[]>([]);
  const [loading, setLoading] = useState(false);

  function toggleAgent(agentName: string) {
    if (channelType === "dm") {
      setSelectedAgents([agentName]);
      return;
    }
    setSelectedAgents((prev) =>
      prev.includes(agentName) ? prev.filter((a) => a !== agentName) : [...prev, agentName],
    );
  }

  async function handleSubmit() {
    if (!name.trim() && channelType === "channel") return;
    if (selectedAgents.length === 0) return;
    setLoading(true);
    try {
      const channelName = channelType === "dm" ? `DM:${selectedAgents[0]}` : name.trim();
      await apiPost("/channels", {
        name: channelName,
        type: channelType,
        description: description.trim() || undefined,
        members: ["user", ...selectedAgents],
        projectDir: projectDir.trim() || undefined,
      });
      onCreated();
      onClose();
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="fixed inset-0 bg-black/20 backdrop-blur-sm flex items-center justify-center z-50">
      <div className="w-full max-w-lg bg-white thick-border comic-shadow flex flex-col">
        {/* Header */}
        <div className="thick-border-b px-6 py-4 flex justify-between items-center">
          <h2 className="text-xl font-black uppercase tracking-tight">CREATE NEW CHANNEL</h2>
          <button onClick={onClose} className="thick-border p-1 hover:bg-red-100">
            <span className="material-symbols-outlined">close</span>
          </button>
        </div>

        {/* Body */}
        <div className="p-6 space-y-5">
          {/* Type toggle */}
          <div className="flex gap-4">
            <label className="flex items-center gap-2 text-xs font-bold uppercase cursor-pointer">
              <input
                type="radio"
                checked={channelType === "channel"}
                onChange={() => setChannelType("channel")}
                className="border-2 border-black w-4 h-4"
              />
              Channel
            </label>
            <label className="flex items-center gap-2 text-xs font-bold uppercase cursor-pointer">
              <input
                type="radio"
                checked={channelType === "dm"}
                onChange={() => setChannelType("dm")}
                className="border-2 border-black w-4 h-4"
              />
              Direct Message
            </label>
          </div>

          {/* Channel name */}
          {channelType === "channel" && (
            <div className="flex flex-col gap-1.5">
              <label className="text-xs font-bold uppercase">CHANNEL_NAME</label>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full thick-border p-3 font-bold placeholder:opacity-30 focus:border-4 outline-none"
                placeholder="e.g. #project-nexora"
              />
            </div>
          )}

          {/* Description */}
          {channelType === "channel" && (
            <div className="flex flex-col gap-1.5">
              <label className="text-xs font-bold uppercase">DESCRIPTION</label>
              <textarea
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                className="w-full thick-border p-3 font-medium placeholder:opacity-30 focus:border-4 outline-none resize-none"
                placeholder="Optional description..."
                rows={2}
              />
            </div>
          )}

          {/* Project Directory */}
          {channelType === "channel" && (
            <div className="flex flex-col gap-1.5">
              <label className="text-xs font-bold uppercase">PROJECT_DIR</label>
              <input
                type="text"
                value={projectDir}
                onChange={(e) => setProjectDir(e.target.value)}
                className="w-full thick-border p-3 font-mono text-sm placeholder:opacity-30 focus:border-4 outline-none"
                placeholder="/path/to/project (Agent 文件操作限制在此目录)"
              />
              <p className="text-xs text-gray-500">
                绑定项目目录后，Agent 只能操作该目录内的文件，并自动读取 PROJECT.md
              </p>
            </div>
          )}

          {/* Agent selection */}
          <div className="flex flex-col gap-1.5">
            <label className="text-xs font-bold uppercase">
              {channelType === "dm" ? "SELECT AGENT" : "ADD AGENTS"}
            </label>
            <div className="thick-border p-2 max-h-40 overflow-y-auto space-y-1">
              {agents.map((agent) => (
                <label
                  key={agent.dirName}
                  className="flex items-center gap-2 px-2 py-1 hover:bg-black/5 cursor-pointer"
                >
                  <input
                    type={channelType === "dm" ? "radio" : "checkbox"}
                    checked={selectedAgents.includes(agent.dirName)}
                    onChange={() => toggleAgent(agent.dirName)}
                    className="border-2 border-black w-4 h-4"
                    name="agent-select"
                  />
                  <div
                    className={`w-2 h-2 border border-black ${
                      agent.status === "busy"
                        ? "bg-orange-400 animate-pulse"
                        : "bg-green-400"
                    }`}
                  />
                  <span className="text-sm font-medium">{agent.displayName || agent.name}</span>
                </label>
              ))}
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="p-6 pt-0 flex justify-end">
          <button
            onClick={handleSubmit}
            disabled={
              loading ||
              (channelType === "channel" && !name.trim()) ||
              selectedAgents.length === 0
            }
            className="thick-border px-8 py-3 font-black uppercase tracking-wider text-sm bg-send-bg comic-shadow active:translate-x-0.5 active:translate-y-0.5 active:shadow-none disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {loading ? "CREATING..." : "CREATE CHANNEL"}
          </button>
        </div>
      </div>
    </div>
  );
}
