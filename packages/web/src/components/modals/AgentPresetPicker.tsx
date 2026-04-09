import { useState, useEffect, useRef } from "react";
import { useAgentPresets, type AgentPresetSummary } from "../../hooks/useAgentPresets";

interface Props {
  onSelect: (preset: AgentPresetSummary) => void;
  onClose: () => void;
}

// 更丰富的颜色映射 - Neo-Brutalism 风格的大胆配色
const colorStyles: Record<string, { bg: string; hover: string; accent: string }> = {
  purple: { bg: "bg-violet-100", hover: "hover:bg-violet-200", accent: "#8B5CF6" },
  pink: { bg: "bg-pink-100", hover: "hover:bg-pink-200", accent: "#EC4899" },
  blue: { bg: "bg-sky-100", hover: "hover:bg-sky-200", accent: "#0EA5E9" },
  green: { bg: "bg-emerald-100", hover: "hover:bg-emerald-200", accent: "#10B981" },
  red: { bg: "bg-rose-100", hover: "hover:bg-rose-200", accent: "#F43F5E" },
  yellow: { bg: "bg-amber-100", hover: "hover:bg-amber-200", accent: "#F59E0B" },
  orange: { bg: "bg-orange-100", hover: "hover:bg-orange-200", accent: "#F97316" },
  teal: { bg: "bg-teal-100", hover: "hover:bg-teal-200", accent: "#14B8A6" },
  cyan: { bg: "bg-cyan-100", hover: "hover:bg-cyan-200", accent: "#06B6D4" },
  gray: { bg: "bg-stone-100", hover: "hover:bg-stone-200", accent: "#78716C" },
  violet: { bg: "bg-violet-100", hover: "hover:bg-violet-200", accent: "#8B5CF6" },
  rose: { bg: "bg-rose-100", hover: "hover:bg-rose-200", accent: "#F43F5E" },
  indigo: { bg: "bg-indigo-100", hover: "hover:bg-indigo-200", accent: "#6366F1" },
};

function getColorStyle(color: string) {
  const key = color.toLowerCase().replace(/[#"']/g, "");
  return colorStyles[key] || colorStyles.gray;
}

// 分类图标映射
const categoryIcons: Record<string, string> = {
  工程: "code",
  设计: "palette",
  营销: "campaign",
  销售: "storefront",
  产品: "inventory_2",
  测试: "bug_report",
  支持: "support_agent",
  专业领域: "psychology",
  项目管理: "assignment",
  学术: "school",
  游戏开发: "sports_esports",
  空间计算: "view_in_ar",
  付费媒体: "ads_click",
  战略: "trending_up",
  blender: "blur_on",
  unity: "gamepad",
  godot: "videogame_asset",
  "unreal-engine": "3d_rotation",
  "roblox-studio": "smart_toy",
  "mcp-memory": "memory",
};

export function AgentPresetPicker({ onSelect, onClose }: Props) {
  const [search, setSearch] = useState("");
  const [selectedCategory, setSelectedCategory] = useState<string | null>(null);
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const gridRef = useRef<HTMLDivElement>(null);

  // 防抖搜索
  useEffect(() => {
    const timer = setTimeout(() => setDebouncedSearch(search), 200);
    return () => clearTimeout(timer);
  }, [search]);

  const { presets, categories, total, loading } = useAgentPresets(
    debouncedSearch || undefined,
    selectedCategory || undefined
  );

  // 关闭时的 ESC 键处理
  useEffect(() => {
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handleEsc);
    return () => window.removeEventListener("keydown", handleEsc);
  }, [onClose]);

  // 分类统计（使用全量数据）
  const { presets: allPresets } = useAgentPresets();
  const categoryStats = categories.reduce(
    (acc, cat) => {
      acc[cat] = allPresets.filter((p) => p.category === cat).length;
      return acc;
    },
    {} as Record<string, number>
  );

  return (
    <div
      className="fixed inset-0 bg-black/40 backdrop-blur-md flex items-center justify-center z-50"
      onClick={(e) => e.target === e.currentTarget && onClose()}
    >
      {/* Modal Container */}
      <div
        className="w-full max-w-6xl bg-white thick-border flex max-h-[90vh] overflow-hidden
          animate-in fade-in zoom-in-95 duration-200"
        style={{ boxShadow: "8px 8px 0px 0px black" }}
      >
        {/* Left Sidebar - Categories */}
        <div className="w-56 shrink-0 thick-border-r bg-sidebar-bg flex flex-col">
          {/* Logo/Title */}
          <div className="p-4 thick-border-b bg-black text-white">
            <div className="text-lg font-black tracking-tight">AGENT</div>
            <div className="text-lg font-black tracking-tight">PRESETS</div>
            <div className="text-[10px] mt-1 opacity-60 font-mono">{total} ROLES</div>
          </div>

          {/* Category List */}
          <div className="flex-1 overflow-y-auto py-2">
            {/* All */}
            <button
              onClick={() => setSelectedCategory(null)}
              className={`w-full px-4 py-2.5 text-left flex items-center gap-2 transition-all
                ${!selectedCategory ? "bg-black text-white font-black" : "hover:bg-black/10 font-bold"}`}
            >
              <span className="material-symbols-outlined text-lg">apps</span>
              <span className="flex-1 text-sm uppercase tracking-wide">全部</span>
              <span className="text-xs opacity-60">{total}</span>
            </button>

            {/* Categories */}
            {categories.map((cat) => (
              <button
                key={cat}
                onClick={() => setSelectedCategory(cat === selectedCategory ? null : cat)}
                className={`w-full px-4 py-2.5 text-left flex items-center gap-2 transition-all
                  ${cat === selectedCategory ? "bg-active-pink text-white font-black" : "hover:bg-black/10 font-medium"}`}
              >
                <span className="material-symbols-outlined text-lg">
                  {categoryIcons[cat] || "folder"}
                </span>
                <span className="flex-1 text-sm truncate">{cat}</span>
                <span className="text-xs opacity-60">{categoryStats[cat] || 0}</span>
              </button>
            ))}
          </div>

          {/* Source Link */}
          <div className="p-3 thick-border-t bg-black/5">
            <a
              href="https://github.com/msitarzewski/agency-agents"
              target="_blank"
              rel="noopener noreferrer"
              className="text-[10px] opacity-50 hover:opacity-100 transition-opacity flex items-center gap-1"
            >
              <span className="material-symbols-outlined text-xs">open_in_new</span>
              agency-agents
            </a>
          </div>
        </div>

        {/* Main Content */}
        <div className="flex-1 flex flex-col min-w-0">
          {/* Header */}
          <div className="thick-border-b px-6 py-4 flex items-center gap-4 shrink-0 bg-main-bg">
            {/* Search */}
            <div className="flex-1 relative">
              <span className="material-symbols-outlined absolute left-3 top-1/2 -translate-y-1/2 opacity-40">
                search
              </span>
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="w-full thick-border p-3 pl-11 pr-10 font-medium placeholder:opacity-30
                  focus:border-4 outline-none bg-white transition-all"
                placeholder="搜索角色名称、描述..."
                autoFocus
              />
              {search && (
                <button
                  onClick={() => setSearch("")}
                  className="absolute right-3 top-1/2 -translate-y-1/2 opacity-40 hover:opacity-100"
                >
                  <span className="material-symbols-outlined text-sm">close</span>
                </button>
              )}
            </div>

            {/* Stats */}
            <div className="text-right shrink-0">
              <div className="text-2xl font-black">{presets.length}</div>
              <div className="text-[10px] uppercase tracking-wider opacity-50">
                {selectedCategory || "角色"}
              </div>
            </div>

            {/* Close */}
            <button
              onClick={onClose}
              className="thick-border p-2 hover:bg-red-100 active:bg-red-200 transition-colors shrink-0"
            >
              <span className="material-symbols-outlined">close</span>
            </button>
          </div>

          {/* Grid */}
          <div ref={gridRef} className="flex-1 overflow-y-auto p-4 bg-surface">
            {loading ? (
              <div className="flex flex-col items-center justify-center h-64 gap-3">
                <div className="relative">
                  <span className="material-symbols-outlined text-5xl animate-spin">
                    progress_activity
                  </span>
                </div>
                <span className="font-bold uppercase tracking-wider text-sm opacity-50">
                  加载中...
                </span>
              </div>
            ) : presets.length === 0 ? (
              <div className="flex flex-col items-center justify-center h-64 gap-3">
                <div className="thick-border p-6 bg-white">
                  <span className="material-symbols-outlined text-5xl opacity-30">search_off</span>
                </div>
                <span className="font-bold uppercase tracking-wider text-sm opacity-50">
                  未找到匹配的角色
                </span>
                <button
                  onClick={() => {
                    setSearch("");
                    setSelectedCategory(null);
                  }}
                  className="thick-border px-4 py-2 text-xs font-bold hover:bg-black hover:text-white transition-colors"
                >
                  清除筛选
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-3 gap-3">
                {presets.map((preset, index) => {
                  const colorStyle = getColorStyle(preset.color);
                  const isHovered = hoveredId === preset.id;

                  return (
                    <button
                      key={preset.id}
                      onClick={() => onSelect(preset)}
                      onMouseEnter={() => setHoveredId(preset.id)}
                      onMouseLeave={() => setHoveredId(null)}
                      className={`thick-border p-0 text-left transition-all duration-150 overflow-hidden
                        ${colorStyle.bg} ${colorStyle.hover}
                        ${isHovered ? "-translate-x-1 -translate-y-1" : ""}`}
                      style={{
                        boxShadow: isHovered ? "4px 4px 0px 0px black" : "none",
                        animationDelay: `${index * 20}ms`,
                      }}
                    >
                      {/* Card Header with Emoji */}
                      <div
                        className="px-3 py-2 flex items-center gap-2 thick-border-b"
                        style={{ backgroundColor: `${colorStyle.accent}15` }}
                      >
                        <span className="text-xl">{preset.emoji}</span>
                        <div className="flex-1 min-w-0">
                          <div className="font-black text-sm truncate leading-tight">
                            {preset.name}
                          </div>
                        </div>
                      </div>

                      {/* Card Body */}
                      <div className="p-3">
                        <div
                          className="text-[10px] font-bold uppercase tracking-wider mb-1.5 flex items-center gap-1"
                          style={{ color: colorStyle.accent }}
                        >
                          <span className="material-symbols-outlined text-xs">
                            {categoryIcons[preset.category] || "folder"}
                          </span>
                          {preset.category}
                        </div>
                        <div className="text-xs leading-relaxed opacity-70 line-clamp-2">
                          {preset.vibe || preset.description}
                        </div>
                      </div>

                      {/* Hover Indicator */}
                      <div
                        className={`h-1 transition-all duration-150 ${isHovered ? "opacity-100" : "opacity-0"}`}
                        style={{ backgroundColor: colorStyle.accent }}
                      />
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Footer */}
          <div className="thick-border-t px-4 py-3 flex items-center justify-between shrink-0 bg-white">
            <div className="flex items-center gap-4 text-xs opacity-50">
              <span className="flex items-center gap-1">
                <span className="material-symbols-outlined text-sm">keyboard</span>
                ESC 关闭
              </span>
              <span className="flex items-center gap-1">
                <span className="material-symbols-outlined text-sm">mouse</span>
                点击选择
              </span>
            </div>
            <button
              onClick={onClose}
              className="thick-border px-6 py-2 font-bold text-sm hover:bg-black hover:text-white transition-colors"
            >
              取消
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
