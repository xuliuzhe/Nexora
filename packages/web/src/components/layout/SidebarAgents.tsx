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

        return (
          <NavLink
            key={agent.name}
            to={linkTo}
            className={({ isActive }) =>
              `flex items-center gap-3 px-3 py-1.5 text-sm font-bold cursor-pointer ${
                isActive
                  ? "bg-primary-fixed border-2 border-black font-black text-black neo-shadow"
                  : "text-black/80 hover:bg-white/50"
              }`
            }
          >
            <div className={`w-2 h-2 border-2 border-black ${statusColor(agent.status)}`} />
            <span>{agent.name}</span>
          </NavLink>
        );
      })}
    </SidebarSection>
  );
}

function statusColor(status: string): string {
  if (status === "online") return "bg-green-500";
  if (status === "busy") return "bg-amber-400";
  return "bg-transparent";
}
