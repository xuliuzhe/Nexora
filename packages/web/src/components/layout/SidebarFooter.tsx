import { useLocation, useNavigate } from "react-router";
import { useUserProfile } from "../../hooks/useUserProfile";
import { PIXEL_AVATARS } from "../../constants/pixelAvatars";

export function SidebarFooter() {
  const navigate = useNavigate();
  const location = useLocation();
  const { user } = useUserProfile();

  const isDashboard = location.pathname === "/" || location.pathname === "/dashboard";
  const isSkills = location.pathname === "/skills";
  const isSettings = location.pathname === "/settings";

  const displayName = user.displayName || user.name;
  const email = user.email || "";
  const avatar = user.avatar || "";

  // Check if avatar is a preset
  const presetAvatar = PIXEL_AVATARS.find((a) => a.id === avatar);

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
        {presetAvatar ? (
          <div
            className="w-8 h-8 shrink-0 thick-border bg-white"
            dangerouslySetInnerHTML={{ __html: presetAvatar.svg }}
          />
        ) : avatar ? (
          <div className="w-8 h-8 shrink-0 thick-border overflow-hidden">
            {avatar.startsWith("http") ? (
              <img src={avatar} alt={displayName} className="w-full h-full object-cover" />
            ) : (
              <div className="w-full h-full bg-sidebar-bg flex items-center justify-center text-lg">
                {avatar}
              </div>
            )}
          </div>
        ) : (
          <div className="w-8 h-8 bg-black shrink-0" />
        )}
        <div className="flex-1 min-w-0">
          <p className="font-black text-xs truncate">{displayName}</p>
          {email && <p className="text-[10px] opacity-60 truncate">{email}</p>}
        </div>
        <button
          onClick={() => navigate("/settings")}
          className={`${isSettings ? "text-active-pink" : "hover:opacity-70"}`}
        >
          <span className="material-symbols-outlined text-lg">settings</span>
        </button>
      </div>
    </div>
  );
}
