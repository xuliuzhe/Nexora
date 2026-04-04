import type { TaskStatus } from "@nexora/shared";

interface Props { status: TaskStatus }

const C: Record<TaskStatus, { label: string; bg: string }> = {
  todo: { label: "TODO", bg: "bg-zinc-200" },
  in_progress: { label: "IN PROGRESS", bg: "bg-primary-container" },
  in_review: { label: "REVIEW", bg: "bg-orange-200" },
  done: { label: "DONE", bg: "bg-emerald-200" },
};

export function TaskStatusBadge({ status }: Props) {
  const c = C[status];
  return (
    <span className={`inline-flex items-center px-2 py-0.5 border border-black text-[9px] font-black uppercase tracking-wider ${c.bg}`}>
      {c.label}
    </span>
  );
}
