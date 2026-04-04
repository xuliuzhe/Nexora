import type { ReactNode } from "react";

interface SidebarSectionProps {
  title: string;
  count?: number;
  open: boolean;
  onToggle: () => void;
  onAdd?: () => void;
  hasNotification?: boolean;
  children?: ReactNode;
}

export function SidebarSection({
  title,
  count,
  open,
  onToggle,
  onAdd,
  hasNotification,
  children,
}: SidebarSectionProps) {
  return (
    <div className="mt-2 space-y-1">
      <div className="px-4 py-2 flex items-center justify-between text-xs font-bold uppercase tracking-tight">
        <button
          onClick={onToggle}
          className="flex items-center gap-1 hover:opacity-80"
        >
          <span className="material-symbols-outlined text-[14px]">
            {open ? "expand_more" : "chevron_right"}
          </span>
          <span>
            {title}{" "}
            {count !== undefined && (
              <span className="opacity-50">{count}</span>
            )}
          </span>
          {hasNotification && (
            <span className="w-1.5 h-1.5 bg-pink-500 rounded-full ml-1" />
          )}
        </button>
        {onAdd && (
          <button onClick={onAdd} className="hover:opacity-80">
            <span className="material-symbols-outlined text-lg">add_box</span>
          </button>
        )}
      </div>
      {open && children}
    </div>
  );
}
