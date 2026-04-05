import type { Task, TaskStatus } from "../../hooks/useTasks";

const STATUS_ICON: Record<TaskStatus, string> = {
  todo: "📋",
  executing: "⚡",
  verifying: "🔍",
  fixing: "🔧",
  done: "✅",
  blocked: "⏸",
  escalated: "⚠️",
};

interface Props {
  tasks: Task[];
  onSelectTask: (taskId: string) => void;
}

export function TaskBar({ tasks, onSelectTask }: Props) {
  if (tasks.length === 0) return null;

  return (
    <div className="flex items-center gap-2 px-4 py-2 thick-border-b bg-surface-container overflow-x-auto shrink-0">
      <span className="text-[10px] font-black uppercase tracking-wider opacity-50 shrink-0">
        Tasks
      </span>
      {tasks.map((task) => (
        <button
          key={task.id}
          onClick={() => onSelectTask(task.id)}
          className="flex items-center gap-1 px-3 py-1 thick-border bg-white hover:bg-black/5 text-xs font-bold shrink-0 max-w-[160px]"
          title={task.title}
        >
          <span>{STATUS_ICON[task.status] ?? "📋"}</span>
          <span className="truncate">{task.title}</span>
        </button>
      ))}
    </div>
  );
}
