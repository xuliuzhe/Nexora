import { useState } from "react";
import { useNavigate } from "react-router";
import { apiPost } from "../../hooks/api";
import { getPresetDetail, type AgentPresetSummary } from "../../hooks/useAgentPresets";
import { AgentPresetPicker } from "./AgentPresetPicker";

interface Props {
  onClose: () => void;
  onCreated: () => void;
}

function toSlug(displayName: string): string {
  return displayName
    .toLowerCase()
    .trim()
    .replace(/[\s_]+/g, "-")
    .replace(/[^a-z0-9-\u4e00-\u9fa5]/g, "") // 保留中文字符
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "");
}

// 生成纯 ASCII slug（用于 agent name）
function toAsciiSlug(displayName: string): string {
  // 如果是纯中文，使用拼音或简单转换
  const ascii = displayName
    .toLowerCase()
    .trim()
    .replace(/[\s_]+/g, "-")
    .replace(/[^a-z0-9-]/g, "")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "");

  // 如果结果为空（纯中文名），返回空让调用方处理
  return ascii;
}

export function CreateAgentModal({ onClose, onCreated }: Props) {
  const navigate = useNavigate();
  const [displayName, setDisplayName] = useState("");
  const [description, setDescription] = useState("");
  const [model, setModel] = useState<"cheap" | "standard" | "expensive">("standard");
  const [skillsInput, setSkillsInput] = useState("");
  const [systemPrompt, setSystemPrompt] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showPresetPicker, setShowPresetPicker] = useState(false);
  const [selectedPreset, setSelectedPreset] = useState<AgentPresetSummary | null>(null);
  const [customSlug, setCustomSlug] = useState(""); // 用于预设角色的自定义 slug

  // 计算实际使用的 slug
  const autoSlug = toAsciiSlug(displayName);
  const slug = customSlug || autoSlug;

  async function handlePresetSelect(preset: AgentPresetSummary) {
    setSelectedPreset(preset);
    setDisplayName(preset.name);
    setDescription(preset.vibe || preset.description);
    // 使用预设的 id 作为 slug（已经是合法的 ASCII 格式）
    setCustomSlug(preset.id);
    setShowPresetPicker(false);

    // 加载完整的 system prompt
    const full = await getPresetDetail(preset.id);
    if (full) {
      setSystemPrompt(full.systemPrompt);
    }
  }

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
        systemPrompt: systemPrompt || undefined,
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
    <>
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
            {/* 从预设创建 */}
            <button
              onClick={() => setShowPresetPicker(true)}
              className="w-full thick-border p-4 flex items-center justify-center gap-3
                bg-primary-container hover:bg-primary-fixed transition-colors
                comic-shadow active:translate-x-0.5 active:translate-y-0.5 active:shadow-none"
            >
              <span className="material-symbols-outlined">auto_awesome</span>
              <span className="font-black uppercase tracking-wider">从预设角色创建</span>
              <span className="text-xs opacity-60">(163+ 角色)</span>
            </button>

            {/* 已选预设提示 */}
            {selectedPreset && (
              <div className="thick-border p-3 bg-green-50 flex items-center gap-3">
                <span className="text-xl">{selectedPreset.emoji}</span>
                <div className="flex-1">
                  <div className="text-xs font-bold">已选择预设</div>
                  <div className="text-sm font-bold">{selectedPreset.name}</div>
                </div>
                <button
                  onClick={() => {
                    setSelectedPreset(null);
                    setDisplayName("");
                    setDescription("");
                    setSystemPrompt("");
                    setCustomSlug("");
                  }}
                  className="thick-border p-1 hover:bg-red-100"
                >
                  <span className="material-symbols-outlined text-sm">close</span>
                </button>
              </div>
            )}

            <div className="relative flex items-center py-2">
              <div className="flex-1 border-t-2 border-black/10" />
              <span className="px-3 text-xs font-bold opacity-30">或手动填写</span>
              <div className="flex-1 border-t-2 border-black/10" />
            </div>

            {/* DISPLAY_NAME */}
            <div className="flex flex-col gap-1.5">
              <label className={labelCls}>DISPLAY_NAME</label>
              <input
                type="text"
                value={displayName}
                onChange={(e) => {
                  setDisplayName(e.target.value);
                  // 如果手动输入名称，清除自定义 slug 让它自动生成
                  if (!selectedPreset) setCustomSlug("");
                }}
                className={inputCls}
                placeholder="e.g. 程序员小张"
              />
            </div>

            {/* SLUG - 当自动生成为空或使用预设时显示 */}
            <div className="flex flex-col gap-1.5">
              <label className={labelCls}>
                SLUG
                <span className="ml-2 opacity-50 normal-case font-normal">
                  (用于 URL 和目录名，仅限英文)
                </span>
              </label>
              <input
                type="text"
                value={slug}
                onChange={(e) => setCustomSlug(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, ""))}
                className={inputCls}
                placeholder="e.g. my-agent"
              />
              {!slug && displayName && (
                <div className="text-[10px] text-red-500 font-bold">
                  请输入英文 slug（中文名称需要手动填写）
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

            {/* System Prompt 预览 */}
            {systemPrompt && (
              <div className="flex flex-col gap-1.5">
                <label className={labelCls}>
                  SYSTEM_PROMPT
                  <span className="ml-2 opacity-50 normal-case font-normal">
                    (来自预设，可在创建后编辑)
                  </span>
                </label>
                <div className="thick-border p-3 bg-code-bg text-white text-xs font-mono max-h-32 overflow-y-auto">
                  <pre className="whitespace-pre-wrap">{systemPrompt.slice(0, 500)}...</pre>
                </div>
              </div>
            )}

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

      {/* 预设选择器 */}
      {showPresetPicker && (
        <AgentPresetPicker
          onSelect={handlePresetSelect}
          onClose={() => setShowPresetPicker(false)}
        />
      )}
    </>
  );
}
