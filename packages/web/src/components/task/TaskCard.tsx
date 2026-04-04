import type { Task, TaskStatus } from "@nexora/shared";

interface Props {
  task: Task;
  onUpdate: (patch: { status?: TaskStatus }) => void;
  onDelete: () => void;
}

const NEXT: Record<TaskStatus, TaskStatus> = {
  todo: "in_progress",
  in_progress: "in_review",
  in_review: "done",
  done: "todo",
};

const STATUS_STYLE: Record<TaskStatus, string> = {
  todo: "bg-zinc-200",
  in_progress: "bg-primary-container",
  in_review: "bg-orange-200",
  done: "bg-emerald-200",
};

export function TaskCard({ task, onUpdate, onDelete }: Props) {
  return (
    <div className="flex items-center gap-4 p-4 bg-white border-2 border-black group">
      <button
        onClick={() => onUpdate({ status: NEXT[task.status] })}
        className={`shrink-0 px-2 py-1 border border-black text-[9px] font-black uppercase tracking-wider ${STATUS_STYLE[task.status]}`}
        title="Advance status"
      >
        {task.status.replace("_", " ")}
      </button>
      <div className="flex-1 min-w-0">
        <p className={`text-sm font-medium ${task.status === "done" ? "line-through text-zinc-400" : ""}`}>
          {task.description}
        </p>
        {task.assignee && (
          <span className="text-[10px] font-bold text-zinc-400 uppercase">
            &rarr; {task.assignee}
          </span>
        )}
      </div>
      <button
        onClick={onDelete}
        className="shrink-0 opacity-0 group-hover:opacity-100 transition-opacity p-1 border border-black hover:bg-red-100"
        title="Delete"
      >
        <span className="material-symbols-outlined text-sm">delete</span>
      </button>
    </div>
  );
}
