import { useState, useEffect } from "react";
import { useNavigate } from "react-router";
import { apiDelete, apiPut } from "../../hooks/api";
import { useSkills, type SkillIndexEntry } from "../../hooks/useSkills";
import type { AgentDetail } from "./AgentPage";

interface Props {
  agent: AgentDetail;
  onSaved: () => void;
}

/** Available tools that can be assigned to agents */
const AVAILABLE_TOOLS = [
  { id: "Read", name: "Read", desc: "读取文件内容" },
  { id: "Edit", name: "Edit", desc: "编辑文件（精确替换）" },
  { id: "Write", name: "Write", desc: "写入/创建文件" },
  { id: "Bash", name: "Bash", desc: "执行 shell 命令" },
  { id: "Glob", name: "Glob", desc: "按模式搜索文件" },
  { id: "Grep", name: "Grep", desc: "搜索文件内容" },
];

export function AgentConfigEditor({ agent, onSaved }: Props) {
  const navigate = useNavigate();
  const { skills: availableSkills, loading: skillsLoading } = useSkills();

  const [displayName, setDisplayName] = useState(agent.config.displayName || "");
  const [description, setDescription] = useState(agent.config.description);
  const [model, setModel] = useState<"cheap" | "standard" | "expensive">(
    agent.config.model,
  );
  const [selectedSkills, setSelectedSkills] = useState<string[]>(
    agent.config.skills,
  );
  const [selectedTools, setSelectedTools] = useState<string[]>(
    agent.config.tools ?? ["Read", "Glob", "Grep"],
  );
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);

  function toggleSkill(skillName: string) {
    setSelectedSkills((prev) =>
      prev.includes(skillName)
        ? prev.filter((s) => s !== skillName)
        : [...prev, skillName],
    );
  }

  function toggleTool(toolId: string) {
    setSelectedTools((prev) =>
      prev.includes(toolId)
        ? prev.filter((t) => t !== toolId)
        : [...prev, toolId],
    );
  }

  async function handleSave() {
    setSaving(true);
    try {
      await apiPut(`/agents/${agent.dirName}`, {
        displayName: displayName.trim() || undefined,
        description: description.trim() || undefined,
        model,
        skills: selectedSkills,
        tools: selectedTools,
      });
      onSaved();
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete() {
    const name = agent.config.displayName || agent.config.name;
    if (!confirm(`确认删除 Agent "${name}"？此操作不可撤销。`)) return;
    setDeleting(true);
    try {
      await apiDelete(`/agents/${agent.dirName}`);
      navigate("/");
    } finally {
      setDeleting(false);
    }
  }

  // Group skills by category
  const groupedSkills = availableSkills.reduce<Record<string, SkillIndexEntry[]>>((acc, skill) => {
    const cat = skill.category || "other";
    if (!acc[cat]) acc[cat] = [];
    acc[cat].push(skill);
    return acc;
  }, {});

  const labelCls = "text-xs font-bold uppercase tracking-wider";
  const inputCls =
    "w-full thick-border p-3 font-medium placeholder:opacity-30 focus:border-4 outline-none bg-white";

  return (
    <div className="p-6 space-y-5 max-w-2xl">
      {/* NAME (read-only) */}
      <div className="flex flex-col gap-1.5">
        <label className={labelCls}>NAME (SLUG)</label>
        <input
          type="text"
          value={agent.config.name}
          readOnly
          className={`${inputCls} opacity-60 cursor-not-allowed`}
        />
      </div>

      {/* DISPLAY_NAME */}
      <div className="flex flex-col gap-1.5">
        <label className={labelCls}>DISPLAY_NAME</label>
        <input
          type="text"
          value={displayName}
          onChange={(e) => setDisplayName(e.target.value)}
          className={inputCls}
          placeholder="显示名称（如：后端架构师）"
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
          <option value="cheap">cheap (Haiku)</option>
          <option value="standard">standard (Sonnet)</option>
          <option value="expensive">expensive (Opus)</option>
        </select>
      </div>

      {/* SKILLS */}
      <div className="flex flex-col gap-1.5">
        <label className={labelCls}>
          SKILLS
          <span className="font-normal opacity-50 ml-2">
            ({selectedSkills.length} 已选)
          </span>
        </label>
        {skillsLoading ? (
          <div className="text-xs opacity-50 p-3">加载技能列表...</div>
        ) : availableSkills.length === 0 ? (
          <div className="text-xs opacity-50 p-3 thick-border bg-gray-50">
            没有可用技能。在 data/skills/ 目录创建技能。
          </div>
        ) : (
          <div className="space-y-3">
            {Object.entries(groupedSkills).map(([category, skills]) => (
              <div key={category}>
                <div className="text-[10px] font-bold uppercase opacity-40 mb-1.5">
                  {category}
                </div>
                <div className="grid grid-cols-2 gap-2">
                  {skills.map((skill) => {
                    const isSelected = selectedSkills.includes(skill.name);
                    return (
                      <button
                        key={skill.name}
                        type="button"
                        onClick={() => toggleSkill(skill.name)}
                        className={`thick-border p-2 text-left transition-colors ${
                          isSelected
                            ? "bg-active-pink text-white"
                            : "bg-white hover:bg-black/5"
                        }`}
                      >
                        <div className="font-bold text-xs">{skill.name}</div>
                        <div className={`text-[10px] mt-0.5 line-clamp-1 ${
                          isSelected ? "opacity-80" : "opacity-50"
                        }`}>
                          {skill.description}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* TOOLS */}
      <div className="flex flex-col gap-1.5">
        <label className={labelCls}>
          TOOLS
          <span className="font-normal opacity-50 ml-2">
            ({selectedTools.length} 已选)
          </span>
        </label>
        <div className="grid grid-cols-2 gap-2">
          {AVAILABLE_TOOLS.map((tool) => {
            const isSelected = selectedTools.includes(tool.id);
            return (
              <button
                key={tool.id}
                type="button"
                onClick={() => toggleTool(tool.id)}
                className={`thick-border p-3 text-left transition-colors ${
                  isSelected
                    ? "bg-black text-white"
                    : "bg-white hover:bg-black/5"
                }`}
              >
                <div className="font-bold text-sm">{tool.name}</div>
                <div className={`text-xs mt-0.5 ${isSelected ? "opacity-70" : "opacity-50"}`}>
                  {tool.desc}
                </div>
              </button>
            );
          })}
        </div>
        <p className="text-xs opacity-50 mt-1">
          {selectedTools.length === 0 ? "⚠️ 无工具 (Agent 将无法执行操作)" : `✓ ${selectedTools.join(", ")}`}
        </p>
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
