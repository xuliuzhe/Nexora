import { useState } from "react";
import { useNavigate } from "react-router";
import { apiPost } from "../../hooks/api";

interface Props {
  onClose: () => void;
  onCreated: () => void;
}

function toSlug(displayName: string): string {
  return displayName
    .toLowerCase()
    .trim()
    .replace(/[\s_]+/g, "-")
    .replace(/[^a-z0-9-]/g, "")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "");
}

export function CreateAgentModal({ onClose, onCreated }: Props) {
  const navigate = useNavigate();
  const [displayName, setDisplayName] = useState("");
  const [description, setDescription] = useState("");
  const [model, setModel] = useState<"cheap" | "standard" | "expensive">("standard");
  const [skillsInput, setSkillsInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const slug = toSlug(displayName);

  async function handleSubmit() {
    if (!displayName.trim() || !slug) return;
    setLoading(true);
    setError(null);
    try {
      await apiPost("/agents", {
        name: slug,
        displayName: displayName.trim(),
        description: description.trim() || undefined,
        skills: skillsInput
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean),
        model,
      });
      onCreated();
      onClose();
      navigate(`/agent/${slug}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Create failed");
    } finally {
      setLoading(false);
    }
  }

  const labelCls = "text-xs font-bold uppercase tracking-wider";
  const inputCls =
    "w-full thick-border p-3 font-medium placeholder:opacity-30 focus:border-4 outline-none bg-white";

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
          {/* DISPLAY_NAME */}
          <div className="flex flex-col gap-1.5">
            <label className={labelCls}>DISPLAY_NAME</label>
            <input
              type="text"
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              className={inputCls}
              placeholder="e.g. 程序员小张"
              autoFocus
            />
            {slug && (
              <div className="text-[10px] opacity-50 font-mono">
                slug: {slug}
              </div>
            )}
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
              onChange={(e) =>
                setModel(e.target.value as "cheap" | "standard" | "expensive")
              }
              className={inputCls}
            >
              <option value="cheap">cheap</option>
              <option value="standard">standard</option>
              <option value="expensive">expensive</option>
            </select>
          </div>

          {/* SKILLS */}
          <div className="flex flex-col gap-1.5">
            <label className={labelCls}>SKILLS (comma-separated)</label>
            <input
              type="text"
              value={skillsInput}
              onChange={(e) => setSkillsInput(e.target.value)}
              className={inputCls}
              placeholder="coding, code_review, testing"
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
            disabled={loading || !displayName.trim() || !slug}
            className="thick-border px-8 py-3 font-black uppercase tracking-wider text-sm bg-send-bg
              comic-shadow active:translate-x-0.5 active:translate-y-0.5 active:shadow-none
              disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {loading ? "CREATING..." : "CREATE AGENT"}
          </button>
        </div>
      </div>
    </div>
  );
}
