import { useLocation, useNavigate } from "react-router";

export function SidebarFooter() {
  const navigate = useNavigate();
  const location = useLocation();

  const isDashboard = location.pathname === "/" || location.pathname === "/dashboard";
  const isSkills = location.pathname === "/skills";

  return (
    <div className="p-3 thick-border-t space-y-2">
      {/* Quick links */}
      <div className="flex gap-2">
        <button
          onClick={() => navigate("/")}
          className={`flex-1 thick-border px-3 py-2 text-xs font-bold uppercase flex items-center justify-center gap-1 ${
            isDashboard ? "bg-active-pink text-white" : "hover:bg-black/5"
          }`}
        >
          <span className="material-symbols-outlined text-sm">dashboard</span>
          统计
        </button>
        <button
          onClick={() => navigate("/skills")}
          className={`flex-1 thick-border px-3 py-2 text-xs font-bold uppercase flex items-center justify-center gap-1 ${
            isSkills ? "bg-active-pink text-white" : "hover:bg-black/5"
          }`}
        >
          <span className="material-symbols-outlined text-sm">psychology</span>
          Skills
        </button>
      </div>

      {/* User card */}
      <div className="bg-white thick-border p-2 flex items-center gap-3">
        <div className="w-8 h-8 bg-black shrink-0" />
        <div className="flex-1 min-w-0">
          <p className="font-black text-xs truncate">OwenXu</p>
          <p className="text-[10px] opacity-60 truncate">xlz669233@163.com</p>
        </div>
        <span className="material-symbols-outlined text-lg cursor-pointer hover:opacity-70">
          settings
        </span>
      </div>
    </div>
  );
}
