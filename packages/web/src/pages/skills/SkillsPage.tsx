import { useState, useEffect } from "react";
import { useSkills, getSkillDetail, type SkillFull, type SkillIndexEntry } from "../../hooks/useSkills";
import { MarkdownContent } from "../../components/chat/MarkdownContent";

export function SkillsPage() {
  const { skills, loading } = useSkills();
  const [selected, setSelected] = useState<string | null>(null);
  const [detail, setDetail] = useState<SkillFull | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);

  // Group skills by category
  const grouped = skills.reduce<Record<string, SkillIndexEntry[]>>((acc, skill) => {
    const cat = skill.category || "uncategorized";
    if (!acc[cat]) acc[cat] = [];
    acc[cat].push(skill);
    return acc;
  }, {});

  async function selectSkill(name: string) {
    setSelected(name);
    setDetailLoading(true);
    const data = await getSkillDetail(name);
    setDetail(data);
    setDetailLoading(false);
  }

  if (loading) {
    return (
      <div className="flex-1 flex items-center justify-center text-sm opacity-50">
        Loading skills...
      </div>
    );
  }

  return (
    <div className="flex-1 flex min-h-0 overflow-hidden">
      {/* Left: skill list */}
      <div className="w-72 shrink-0 thick-border-r flex flex-col">
        <div className="thick-border-b px-4 py-4">
          <h1 className="font-black text-lg uppercase tracking-tight">SKILLS</h1>
          <p className="text-xs opacity-50 mt-1">{skills.length} 个可用技能</p>
        </div>
        <div className="flex-1 overflow-y-auto">
          {Object.entries(grouped).map(([category, categorySkills]) => (
            <div key={category}>
              <div className="px-4 py-2 text-xs font-bold uppercase tracking-wider opacity-50 bg-black/5">
                {category}
              </div>
              {categorySkills.map((skill) => (
                <button
                  key={skill.name}
                  onClick={() => selectSkill(skill.name)}
                  className={`w-full text-left px-4 py-3 thick-border-b ${
                    selected === skill.name
                      ? "bg-black text-white"
                      : "hover:bg-black/5"
                  }`}
                >
                  <div className="font-bold text-sm">{skill.name}</div>
                  <div className={`text-xs mt-0.5 line-clamp-2 ${
                    selected === skill.name ? "opacity-70" : "opacity-50"
                  }`}>
                    {skill.description}
                  </div>
                  {skill.tags.length > 0 && (
                    <div className="flex gap-1 mt-1.5 flex-wrap">
                      {skill.tags.slice(0, 3).map((tag) => (
                        <span
                          key={tag}
                          className={`text-[10px] px-1.5 py-0.5 ${
                            selected === skill.name
                              ? "bg-white/20"
                              : "bg-black/10"
                          }`}
                        >
                          {tag}
                        </span>
                      ))}
                    </div>
                  )}
                </button>
              ))}
            </div>
          ))}
          {skills.length === 0 && (
            <div className="px-4 py-8 text-center text-xs opacity-40">
              没有技能。在 data/skills/ 目录创建技能。
            </div>
          )}
        </div>
      </div>

      {/* Right: skill detail */}
      <div className="flex-1 flex flex-col min-w-0 overflow-hidden">
        {selected && detail ? (
          <>
            <div className="thick-border-b px-6 py-4 shrink-0">
              <div className="flex items-center gap-3">
                <h2 className="font-black text-xl uppercase">{detail.name}</h2>
                {detail.version && (
                  <span className="text-xs font-mono opacity-50">v{detail.version}</span>
                )}
              </div>
              <p className="text-sm opacity-60 mt-1">{detail.description}</p>
              <div className="flex gap-2 mt-2">
                <span className="text-xs px-2 py-0.5 thick-border bg-white">
                  {detail.category}
                </span>
                {detail.tags.map((tag) => (
                  <span key={tag} className="text-xs px-2 py-0.5 bg-black/10">
                    {tag}
                  </span>
                ))}
              </div>
            </div>
            <div className="flex-1 overflow-y-auto p-6">
              {detailLoading ? (
                <div className="text-sm opacity-50">Loading...</div>
              ) : (
                <div className="prose prose-sm max-w-none">
                  <MarkdownContent content={detail.content} />
                </div>
              )}
              {detail.references.length > 0 && (
                <div className="mt-8 pt-6 border-t-2 border-black">
                  <h3 className="font-bold text-sm uppercase mb-3">
                    参考文件 ({detail.references.length})
                  </h3>
                  <div className="flex flex-wrap gap-2">
                    {detail.references.map((ref) => (
                      <span
                        key={ref}
                        className="text-xs px-2 py-1 thick-border bg-white font-mono"
                      >
                        {ref}
                      </span>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </>
        ) : (
          <div className="flex-1 flex items-center justify-center text-sm opacity-40">
            选择一个技能查看详情
          </div>
        )}
      </div>
    </div>
  );
}
