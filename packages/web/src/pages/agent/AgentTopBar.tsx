import type { AgentInfo } from "../../stores/WorkspaceProvider";

interface Props { agent: AgentInfo }

export function AgentTopBar({ agent }: Props) {
  return (
    <header className="flex justify-between items-center px-6 py-4 border-b-2 border-black bg-surface-bright sticky top-0 z-10">
      <div className="flex items-center gap-4">
        <div className="headline-font font-black text-xl uppercase tracking-tight">
          {agent.name}
        </div>
        <div className={`w-2.5 h-2.5 border border-black ${
          agent.status === "online" ? "bg-green-500" : agent.status === "busy" ? "bg-amber-400" : "bg-transparent"
        }`} />
      </div>
      <div className="flex items-center gap-2">
        <span className="text-xs font-bold uppercase bg-white border-2 border-black px-3 py-1">{agent.model}</span>
      </div>
    </header>
  );
}
