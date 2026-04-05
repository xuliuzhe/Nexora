import { useState } from "react";
import { useNavigate } from "react-router";
import { apiPost } from "../../hooks/api";

interface Props {
  onClose: () => void;
  onCreated: () => void;
}

export function CreateAgentModal({ onClose, onCreated }: Props) {
  const navigate = useNavigate();
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [model, setModel] = useState<"cheap" | "expensive">("cheap");
  const [tools, setTools] = useState("");
  const [memoryScope, setMemoryScope] = useState<"global" | "project" | "own">("own");
  const [systemPrompt, setSystemPrompt] = useState("");
  const [loading, setLoading] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit() {
    const trimmedName = name.trim();
    if (!trimmedName) return;
    setLoading(true);
    setError(null);
    try {
      await apiPost("/agents", {
        name: trimmedName,
        description: description.trim() || undefined,
        model,
        autoUpgrade: false,
        tools: tools.split(",").map((t) => t.trim()).filter(Boolean),
        memoryScope,
        systemPrompt: systemPrompt.trim() || undefined,
        maxToolRounds: 20,
        maxDepth: 5,
      });
      onCreated();
      onClose();
      navigate(`/agent/${trimmedName}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Create failed");
    } finally {
      setLoading(false);
    }
  }

  const labelCls = "text-xs font-bold uppercase tracking-wider";

  async function handleGenerate() {
    const trimmedName = name.trim();
    if (!trimmedName) return;
    setGenerating(true);
    setError(null);
    try {
      const res = await apiPost<{ systemPrompt: string }>("/agents/generate-prompt", {
        name: trimmedName,
        description: description.trim() || undefined,
      });
      setSystemPrompt(res.systemPrompt);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Generate failed");
    } finally {
      setGenerating(false);
    }
  }

  const inputCls = "w-full thick-border p-3 font-medium placeholder:opacity-30 focus:border-4 outline-none bg-white";

  return (
    <div className="fixed inset-0 bg-black/20 backdrop-blur-sm flex items-center justify-center z-50">
      <div className="w-full max-w-lg bg-white thick-border comic-shadow flex flex-col max-h-[90vh]">
        {/* Header */}
        <div className="thick-border-b px-6 py-4 flex justify-between items-center shrink-0">
          <h2 className="text-xl font-black uppercase tracking-tight">CREATE AGENT</h2>
          <button onClick={onClose} className="thick-border p-1 hover:bg-red-100">
            <span className="material-symbols-outlined">close</span>
          </button>
        </div>

        {/* Body */}
        <div className="p-6 space-y-4 overflow-y-auto">
          {/* AGENT_NAME */}
          <div className="flex flex-col gap-1.5">
            <label className={labelCls}>AGENT_NAME</label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className={inputCls}
              placeholder="e.g. code-reviewer"
              autoFocus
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
          <div className="flex gap-4">
            <div className="flex flex-col gap-1.5 flex-1">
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
            <div className="flex flex-col gap-1.5 flex-1">
              <label className={labelCls}>MEMORY_SCOPE</label>
              <select
                value={memoryScope}
                onChange={(e) => setMemoryScope(e.target.value as "global" | "project" | "own")}
                className={inputCls}
              >
                <option value="own">own</option>
                <option value="project">project</option>
                <option value="global">global</option>
              </select>
            </div>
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

          {/* SYSTEM_PROMPT */}
          <div className="flex flex-col gap-1.5">
            <div className="flex items-center justify-between">
              <label className={labelCls}>SYSTEM_PROMPT</label>
              <button
                type="button"
                onClick={handleGenerate}
                disabled={generating || !name.trim()}
                className="thick-border px-3 py-1 text-xs font-bold uppercase tracking-wider bg-yellow-100 hover:bg-yellow-200 disabled:opacity-40 disabled:cursor-not-allowed"
              >
                {generating ? "GENERATING..." : "AI GENERATE"}
              </button>
            </div>
            <textarea
              value={systemPrompt}
              onChange={(e) => setSystemPrompt(e.target.value)}
              className={`${inputCls} resize-none font-mono text-xs`}
              rows={4}
              placeholder="You are a helpful assistant..."
            />
          </div>

          {error && (
            <div className="thick-border p-3 bg-red-50 text-red-700 text-xs font-bold">
              ERROR: {error}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="p-6 pt-0 flex justify-end shrink-0">
          <button
            onClick={handleSubmit}
            disabled={loading || !name.trim()}
            className="thick-border px-8 py-3 font-black uppercase tracking-wider text-sm bg-send-bg comic-shadow active:translate-x-0.5 active:translate-y-0.5 active:shadow-none disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {loading ? "CREATING..." : "CREATE AGENT"}
          </button>
        </div>
      </div>
    </div>
  );
}
