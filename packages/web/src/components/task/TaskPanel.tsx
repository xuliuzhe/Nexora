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

function formatDate(iso: string): string {
  const d = new Date(iso);
  return d.toLocaleString("zh-CN", {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

interface Props {
  task: Task;
  allTasks: Task[];
  onClose: () => void;
}

export function TaskPanel({ task, allTasks, onClose }: Props) {
  const badge = STATUS_BADGE[task.status] ?? STATUS_BADGE.todo;

  // Dependencies (tasks this one depends on)
  const deps = task.dependsOn
    .map((id) => allTasks.find((t) => t.id === id))
    .filter(Boolean) as Task[];

  // Downstream (tasks that depend on this one)
  const downstream = allTasks.filter((t) => t.dependsOn.includes(task.id));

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
            {task.previousStatus && (
              <span className="text-[10px] opacity-50">
                ← {STATUS_BADGE[task.previousStatus as TaskStatus]?.label ?? task.previousStatus}
              </span>
            )}
          </div>
        </div>

        {/* Assignee / Verifier */}
        <div className="grid grid-cols-2 gap-2">
          {task.assignee && (
            <div className="thick-border p-2 bg-gray-50">
              <div className="text-[10px] font-bold opacity-50 uppercase">执行人</div>
              <div className="text-sm font-bold mt-0.5">{task.assignee}</div>
            </div>
          )}
          {task.verifier && (
            <div className="thick-border p-2 bg-gray-50">
              <div className="text-[10px] font-bold opacity-50 uppercase">验证人</div>
              <div className="text-sm font-bold mt-0.5">{task.verifier}</div>
            </div>
          )}
        </div>

        {/* Verify attempts */}
        {task.maxVerifyAttempts > 0 && (
          <div className="flex items-center gap-2">
            <div className="text-xs font-bold opacity-50">验证次数:</div>
            <div className="flex gap-1">
              {Array.from({ length: task.maxVerifyAttempts }).map((_, i) => (
                <div
                  key={i}
                  className={`w-3 h-3 thick-border ${
                    i < task.verifyCount ? "bg-yellow-400" : "bg-white"
                  }`}
                />
              ))}
            </div>
            <span className="text-xs opacity-50">
              {task.verifyCount}/{task.maxVerifyAttempts}
            </span>
          </div>
        )}

        {/* Description */}
        {task.description && (
          <div>
            <div className="text-xs font-black uppercase tracking-wider opacity-60 mb-1">
              描述
            </div>
            <p className="text-xs whitespace-pre-wrap bg-gray-50 thick-border p-2">
              {task.description}
            </p>
          </div>
        )}

        {/* Acceptance Criteria */}
        {task.acceptanceCriteria.length > 0 && (
          <div>
            <div className="text-xs font-black uppercase tracking-wider opacity-60 mb-1">
              验收标准 ({task.acceptanceCriteria.length})
            </div>
            <ul className="space-y-1">
              {task.acceptanceCriteria.map((c, i) => (
                <li key={i} className="flex items-start gap-1.5 text-xs thick-border p-2 bg-white">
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
              证据 ({task.evidence.length})
            </div>
            <ul className="space-y-1">
              {task.evidence.map((e, i) => (
                <li
                  key={i}
                  className="text-xs font-mono bg-gray-50 thick-border px-2 py-1 break-all"
                >
                  {e}
                </li>
              ))}
            </ul>
          </div>
        )}

        {/* Dependencies (upstream) */}
        {deps.length > 0 && (
          <div>
            <div className="text-xs font-black uppercase tracking-wider opacity-60 mb-1">
              上游依赖 ({deps.length})
            </div>
            <ul className="space-y-1">
              {deps.map((dep) => {
                const depBadge = STATUS_BADGE[dep.status] ?? STATUS_BADGE.todo;
                return (
                  <li key={dep.id} className="flex items-center gap-2 text-xs thick-border p-2 bg-white">
                    <span
                      className={`px-1.5 py-0.5 thick-border font-bold text-[10px] ${depBadge.cls}`}
                    >
                      {depBadge.label}
                    </span>
                    <span className="truncate flex-1">{dep.title}</span>
                  </li>
                );
              })}
            </ul>
          </div>
        )}

        {/* Downstream (tasks that depend on this) */}
        {downstream.length > 0 && (
          <div>
            <div className="text-xs font-black uppercase tracking-wider opacity-60 mb-1">
              下游任务 ({downstream.length})
            </div>
            <ul className="space-y-1">
              {downstream.map((ds) => {
                const dsBadge = STATUS_BADGE[ds.status] ?? STATUS_BADGE.todo;
                return (
                  <li key={ds.id} className="flex items-center gap-2 text-xs thick-border p-2 bg-white">
                    <span
                      className={`px-1.5 py-0.5 thick-border font-bold text-[10px] ${dsBadge.cls}`}
                    >
                      {dsBadge.label}
                    </span>
                    <span className="truncate flex-1">{ds.title}</span>
                  </li>
                );
              })}
            </ul>
          </div>
        )}

        {/* Timestamps */}
        <div className="pt-2 border-t-2 border-black space-y-1">
          <div className="text-xs flex justify-between">
            <span className="opacity-50">创建时间</span>
            <span className="font-mono">{formatDate(task.createdAt)}</span>
          </div>
          <div className="text-xs flex justify-between">
            <span className="opacity-50">更新时间</span>
            <span className="font-mono">{formatDate(task.updatedAt)}</span>
          </div>
        </div>
      </div>
    </div>
  );
}
