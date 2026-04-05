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
  const [description, setDescription] = useState(agent.config.description);
  const [model, setModel] = useState<"cheap" | "standard" | "expensive">(
    agent.config.model,
  );
  const [skillsInput, setSkillsInput] = useState(
    agent.config.skills.join(", "),
  );
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);

  async function handleSave() {
    setSaving(true);
    try {
      await apiPut(`/agents/${agent.dirName}`, {
        description: description.trim() || undefined,
        model,
        skills: skillsInput
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean),
      });
      onSaved();
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete() {
    if (!confirm(`确认删除 Agent "${agent.config.name}"？此操作不可撤销。`)) return;
    setDeleting(true);
    try {
      await apiDelete(`/agents/${agent.dirName}`);
      navigate("/");
    } finally {
      setDeleting(false);
    }
  }

  const labelCls = "text-xs font-bold uppercase tracking-wider";
  const inputCls =
    "w-full thick-border p-3 font-medium placeholder:opacity-30 focus:border-4 outline-none bg-white";

  return (
    <div className="p-6 space-y-5 max-w-2xl">
      {/* NAME (read-only) */}
      <div className="flex flex-col gap-1.5">
        <label className={labelCls}>NAME</label>
        <input
          type="text"
          value={agent.config.name}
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

      {/* Action buttons */}
      <div className="flex gap-4 pt-2">
        <button
          onClick={handleSave}
          disabled={saving}
          className="thick-border px-8 py-3 font-black uppercase tracking-wider text-sm bg-send-bg
            comic-shadow active:translate-x-0.5 active:translate-y-0.5 active:shadow-none
            disabled:opacity-50"
        >
          {saving ? "SAVING..." : "SAVE CONFIGURATION"}
        </button>
        <button
          onClick={handleDelete}
          disabled={deleting}
          className="thick-border px-6 py-3 font-black uppercase tracking-wider text-sm bg-red-100
            hover:bg-red-200 comic-shadow active:translate-x-0.5 active:translate-y-0.5
            active:shadow-none disabled:opacity-50"
        >
          {deleting ? "DELETING..." : "DELETE AGENT"}
        </button>
      </div>
    </div>
  );
}
