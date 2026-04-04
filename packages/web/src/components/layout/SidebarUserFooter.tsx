import { NavLink } from "react-router";

export function SidebarUserFooter() {
  return (
    <div className="mt-auto p-2 border-t-2 border-black space-y-1 bg-primary-container/80">
      <NavLink
        to="/settings"
        className="flex items-center gap-3 px-3 py-2 text-black/70 hover:bg-white/50 cursor-pointer"
      >
        <span className="material-symbols-outlined">settings</span>
        <span className="font-['Space_Grotesk'] uppercase tracking-wider text-xs font-bold">
          Settings
        </span>
      </NavLink>
      <div className="flex items-center gap-3 px-3 py-2 text-black/70 hover:bg-white/50 cursor-pointer">
        <span className="material-symbols-outlined">help</span>
        <span className="font-['Space_Grotesk'] uppercase tracking-wider text-xs font-bold">
          Help
        </span>
      </div>
    </div>
  );
}
