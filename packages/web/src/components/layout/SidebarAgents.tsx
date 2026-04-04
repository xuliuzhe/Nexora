import { NavLink } from "react-router";
import { useWorkspace } from "../../stores/WorkspaceProvider";
import { SidebarSection } from "./Sidebar";

export function SidebarAgents() {
  const { state } = useWorkspace();

  return (
    <SidebarSection title="Agents">
      {state.agents.map((agent) => {
        const dm = state.channels.find(
          (ch) => ch.type === "dm" && ch.members.includes(agent.name),
        );
        const linkTo = dm ? `/channels/${dm.id}` : `/agents/${agent.name}`;
        const isOffline = agent.status === "offline";

        return (
          <NavLink
            key={agent.name}
            to={linkTo}
            className={({ isActive }) =>
              [
                "flex items-center gap-3 px-3 py-1.5 text-sm cursor-pointer",
                isActive
                  ? "bg-white border-2 border-black font-black text-black translate-x-1 translate-y-1"
                  : "text-black/80 hover:bg-white/50 font-bold",
                isOffline ? "opacity-60" : "",
              ].join(" ")
            }
          >
            <div className={`w-2 h-2 border border-black ${statusColor(agent.status)}`} />
            <span>{agent.name}</span>
          </NavLink>
        );
      })}
    </SidebarSection>
  );
}

function statusColor(status: string): string {
  if (status === "online") return "bg-green-500";
  if (status === "busy") return "bg-zinc-400";
  return "bg-transparent";
}
