import { useState } from "react";
import { useNavigate } from "react-router";
import { apiDelete, apiPut } from "../../hooks/api";
import type { AgentDetail } from "./AgentPage";

interface Props {
  agent: AgentDetail;
  onSaved: () => void;
}

export function AgentConfigEditor({ agent, onSaved }: Props) {
  const navigate = useNavigate();
  const [description, setDescription] = useState(agent.description);
  const [model, setModel] = useState<"cheap" | "expensive">(agent.model);
  const [autoUpgrade, setAutoUpgrade] = useState(agent.autoUpgrade);
  const [tools, setTools] = useState(agent.tools.join(", "));
  const [memoryScope, setMemoryScope] = useState(agent.memoryScope);
  const [systemPrompt, setSystemPrompt] = useState(agent.systemPrompt ?? "");
  const [maxToolRounds, setMaxToolRounds] = useState(agent.maxToolRounds);
  const [maxDepth, setMaxDepth] = useState(agent.maxDepth);
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);

  async function handleSave() {
    setSaving(true);
    try {
      await apiPut(`/agents/${agent.name}`, {
        description: description.trim() || undefined,
        model,
        autoUpgrade,
        tools: tools.split(",").map((t) => t.trim()).filter(Boolean),
        memoryScope,
        systemPrompt: systemPrompt.trim() || undefined,
        maxToolRounds,
        maxDepth,
      });
      onSaved();
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete() {
    if (!confirm(`确认删除 Agent "${agent.name}"？此操作不可撤销。`)) return;
    setDeleting(true);
    try {
      await apiDelete(`/agents/${agent.name}`);
      navigate("/");
    } finally {
      setDeleting(false);
    }
  }

  const labelCls = "text-xs font-bold uppercase tracking-wider";
  const inputCls = "w-full thick-border p-3 font-medium placeholder:opacity-30 focus:border-4 outline-none bg-white";

  return (
    <div className="p-6 space-y-5 max-w-2xl">
      {/* NAME */}
      <div className="flex flex-col gap-1.5">
        <label className={labelCls}>NAME</label>
        <input
          type="text"
          value={agent.name}
          readOnly
          className={`${inputCls} opacity-60 cursor-not-allowed`}
        />
      </div>

      {/* DESCRIPTION */}
      <div className="flex flex-col gap-1.5">
        <label className={labelCls}>DESCRIPTION</label>
        <textarea
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          className={`${inputCls} resize-none`}
          rows={2}
          placeholder="What does this agent do?"
        />
      </div>

      {/* MODEL */}
      <div className="flex flex-col gap-1.5">
        <label className={labelCls}>MODEL</label>
        <select
          value={model}
          onChange={(e) => setModel(e.target.value as "cheap" | "expensive")}
          className={inputCls}
        >
          <option value="cheap">cheap</option>
          <option value="expensive">expensive</option>
        </select>
      </div>

      {/* AUTO_UPGRADE */}
      <div className="flex items-center gap-3">
        <label className={`${labelCls} cursor-pointer flex items-center gap-2`}>
          <input
            type="checkbox"
            checked={autoUpgrade}
            onChange={(e) => setAutoUpgrade(e.target.checked)}
            className="w-4 h-4 border-2 border-black"
          />
          AUTO_UPGRADE
        </label>
        <span className="text-xs opacity-50">cheap → expensive on failure</span>
      </div>

      {/* TOOLS */}
      <div className="flex flex-col gap-1.5">
        <label className={labelCls}>TOOLS (comma-separated)</label>
        <input
          type="text"
          value={tools}
          onChange={(e) => setTools(e.target.value)}
          className={inputCls}
          placeholder="bash, file_read, web_search"
        />
      </div>

      {/* MEMORY_SCOPE */}
      <div className="flex flex-col gap-1.5">
        <label className={labelCls}>MEMORY_SCOPE</label>
        <select
          value={memoryScope}
          onChange={(e) => setMemoryScope(e.target.value as "global" | "project" | "own")}
          className={inputCls}
        >
          <option value="global">global</option>
          <option value="project">project</option>
          <option value="own">own</option>
        </select>
      </div>

      {/* SYSTEM_PROMPT */}
      <div className="flex flex-col gap-1.5">
        <label className={labelCls}>SYSTEM_PROMPT</label>
        <textarea
          value={systemPrompt}
          onChange={(e) => setSystemPrompt(e.target.value)}
          className={`${inputCls} resize-y font-mono text-xs`}
          rows={6}
          placeholder="You are a helpful assistant..."
        />
      </div>

      {/* MAX_TOOL_ROUNDS */}
      <div className="flex gap-6">
        <div className="flex flex-col gap-1.5 flex-1">
          <label className={labelCls}>MAX_TOOL_ROUNDS</label>
          <input
            type="number"
            value={maxToolRounds}
            onChange={(e) => setMaxToolRounds(Number(e.target.value))}
            className={inputCls}
            min={1}
            max={100}
          />
        </div>
        <div className="flex flex-col gap-1.5 flex-1">
          <label className={labelCls}>MAX_DEPTH</label>
          <input
            type="number"
            value={maxDepth}
            onChange={(e) => setMaxDepth(Number(e.target.value))}
            className={inputCls}
            min={1}
            max={20}
          />
        </div>
      </div>

      {/* Action buttons */}
      <div className="flex gap-4 pt-2">
        <button
          onClick={handleSave}
          disabled={saving}
          className="thick-border px-8 py-3 font-black uppercase tracking-wider text-sm bg-send-bg comic-shadow active:translate-x-0.5 active:translate-y-0.5 active:shadow-none disabled:opacity-50"
        >
          {saving ? "SAVING..." : "SAVE CONFIGURATION"}
        </button>
        <button
          onClick={handleDelete}
          disabled={deleting}
          className="thick-border px-6 py-3 font-black uppercase tracking-wider text-sm bg-red-100 hover:bg-red-200 comic-shadow active:translate-x-0.5 active:translate-y-0.5 active:shadow-none disabled:opacity-50"
        >
          {deleting ? "DELETING..." : "DELETE AGENT"}
        </button>
      </div>
    </div>
  );
}
