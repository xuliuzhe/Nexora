import type { TaskStatus } from "@nexora/shared";

interface Props {
  activeFilter: TaskStatus | null;
  onFilterChange: (status: TaskStatus | null) => void;
}

const STATUSES: { value: TaskStatus | null; label: string }[] = [
  { value: null, label: "ALL" },
  { value: "todo", label: "TODO" },
  { value: "in_progress", label: "IN PROGRESS" },
  { value: "in_review", label: "REVIEW" },
  { value: "done", label: "DONE" },
];

export function TaskFilters({ activeFilter, onFilterChange }: Props) {
  return (
    <div className="flex gap-1">
      {STATUSES.map((s) => (
        <button
          key={s.value ?? "all"}
          onClick={() => onFilterChange(s.value)}
          className={`px-3 py-1 text-[10px] font-black uppercase tracking-wider border-2 border-black transition-colors ${
            activeFilter === s.value
              ? "bg-primary-container text-black"
              : "bg-white text-black/40 hover:bg-surface-high"
          }`}
        >
          {s.label}
        </button>
      ))}
    </div>
  );
}
