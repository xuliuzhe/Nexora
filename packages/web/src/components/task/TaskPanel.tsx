import type { Task, TaskStatus } from "../../hooks/useTasks";

const STATUS_BADGE: Record<TaskStatus, { label: string; cls: string }> = {
  todo: { label: "待办", cls: "bg-gray-100 text-gray-700" },
  executing: { label: "执行中", cls: "bg-yellow-100 text-yellow-800" },
  verifying: { label: "验证中", cls: "bg-blue-100 text-blue-800" },
  fixing: { label: "修复中", cls: "bg-orange-100 text-orange-800" },
  done: { label: "已完成", cls: "bg-green-100 text-green-800" },
  blocked: { label: "阻塞", cls: "bg-red-100 text-red-800" },
  escalated: { label: "升级", cls: "bg-purple-100 text-purple-800" },
};

interface Props {
  task: Task;
  allTasks: Task[];
  onClose: () => void;
}

export function TaskPanel({ task, allTasks, onClose }: Props) {
  const badge = STATUS_BADGE[task.status] ?? STATUS_BADGE.todo;
  const deps = task.dependsOn
    .map((id) => allTasks.find((t) => t.id === id))
    .filter(Boolean) as Task[];

  return (
    <div className="w-80 shrink-0 thick-border-l flex flex-col h-full bg-white overflow-hidden">
      {/* Header */}
      <div className="thick-border-b px-4 py-3 flex items-center justify-between shrink-0">
        <span className="text-xs font-black uppercase tracking-wider">Task Detail</span>
        <button
          onClick={onClose}
          className="thick-border p-0.5 hover:bg-red-100"
        >
          <span className="material-symbols-outlined text-sm">close</span>
        </button>
      </div>

      {/* Content */}
      <div className="flex-1 overflow-y-auto p-4 space-y-4">
        {/* Title + Status */}
        <div>
          <h2 className="font-black text-base leading-tight">{task.title}</h2>
          <div className="mt-2 flex items-center gap-2 flex-wrap">
            <span
              className={`text-xs font-bold px-2 py-0.5 thick-border ${badge.cls}`}
            >
              {badge.label}
            </span>
          </div>
        </div>

        {/* Assignee / Verifier */}
        <div className="space-y-1">
          {task.assignee && (
            <div className="text-xs">
              <span className="font-bold opacity-60">执行人：</span>
              <span className="font-medium">{task.assignee}</span>
            </div>
          )}
          {task.verifier && (
            <div className="text-xs">
              <span className="font-bold opacity-60">验证人：</span>
              <span className="font-medium">{task.verifier}</span>
            </div>
          )}
        </div>

        {/* Description */}
        {task.description && (
          <div>
            <div className="text-xs font-black uppercase tracking-wider opacity-60 mb-1">
              描述
            </div>
            <p className="text-xs whitespace-pre-wrap">{task.description}</p>
          </div>
        )}

        {/* Acceptance Criteria */}
        {task.acceptanceCriteria.length > 0 && (
          <div>
            <div className="text-xs font-black uppercase tracking-wider opacity-60 mb-1">
              验收标准
            </div>
            <ul className="space-y-1">
              {task.acceptanceCriteria.map((c, i) => (
                <li key={i} className="flex items-start gap-1.5 text-xs">
                  <span className="shrink-0 mt-0.5">
                    {task.status === "done" ? "✅" : "⬜"}
                  </span>
                  <span>{c}</span>
                </li>
              ))}
            </ul>
          </div>
        )}

        {/* Evidence */}
        {task.evidence.length > 0 && (
          <div>
            <div className="text-xs font-black uppercase tracking-wider opacity-60 mb-1">
              证据
            </div>
            <ul className="space-y-1">
              {task.evidence.map((e, i) => (
                <li
                  key={i}
                  className="text-xs font-mono bg-gray-50 thick-border px-2 py-1"
                >
                  {e}
                </li>
              ))}
            </ul>
          </div>
        )}

        {/* Dependencies */}
        {deps.length > 0 && (
          <div>
            <div className="text-xs font-black uppercase tracking-wider opacity-60 mb-1">
              依赖
            </div>
            <ul className="space-y-1">
              {deps.map((dep) => {
                const depBadge = STATUS_BADGE[dep.status] ?? STATUS_BADGE.todo;
                return (
                  <li key={dep.id} className="flex items-center gap-2 text-xs">
                    <span
                      className={`px-1.5 py-0.5 thick-border font-bold ${depBadge.cls}`}
                    >
                      {depBadge.label}
                    </span>
                    <span className="truncate">{dep.title}</span>
                  </li>
                );
              })}
            </ul>
          </div>
        )}
      </div>
    </div>
  );
}
