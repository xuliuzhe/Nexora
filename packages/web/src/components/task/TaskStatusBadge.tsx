import type { TaskStatus } from "@nexora/shared";

interface Props { status: TaskStatus }

const C: Record<TaskStatus, { label: string; bg: string }> = {
  todo: { label: "TODO", bg: "bg-surface-highest" },
  in_progress: { label: "IN PROGRESS", bg: "bg-primary-container" },
  in_review: { label: "REVIEW", bg: "bg-orange-200" },
  done: { label: "DONE", bg: "bg-tertiary-container" },
};

export function TaskStatusBadge({ status }: Props) {
  const c = C[status];
  return (
    <span className={`inline-flex items-center px-2 py-0.5 border-2 border-black text-[9px] font-black uppercase tracking-wider ${c.bg}`}>
      {c.label}
    </span>
  );
}
