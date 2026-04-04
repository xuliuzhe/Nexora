import { NavLink } from "react-router";
import { useWorkspace } from "../../stores/WorkspaceProvider";
import { SidebarSection } from "./Sidebar";

export function SidebarChannels() {
  const { state } = useWorkspace();
  const channels = state.channels.filter((ch) => ch.type === "channel");

  return (
    <SidebarSection title="Channels">
      {channels.map((ch) => (
        <NavLink
          key={ch.id}
          to={`/channels/${ch.id}`}
          className={({ isActive }) =>
            isActive
              ? "flex items-center gap-3 px-3 py-1.5 bg-primary-fixed border-2 border-black font-black text-black text-sm neo-shadow"
              : "flex items-center gap-3 px-3 py-1.5 text-black/80 hover:bg-white/50 cursor-pointer text-sm font-bold"
          }
        >
          <span className="w-4">#</span>
          <span>{ch.name.replace(/^#/, "")}</span>
        </NavLink>
      ))}
    </SidebarSection>
  );
}
