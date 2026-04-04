import type { AgentInfo } from "../../stores/WorkspaceProvider";

interface AgentProfileProps {
  agent: AgentInfo;
}

export function AgentProfile({ agent }: AgentProfileProps) {
  return (
    <div className="p-5 max-w-lg">
      <h3 className="text-sm font-semibold mb-4">Agent Configuration</h3>
      <dl className="space-y-3">
        <div>
          <dt className="text-xs font-medium text-zinc-400 uppercase">Name</dt>
          <dd className="mt-0.5 text-sm">{agent.name}</dd>
        </div>
        <div>
          <dt className="text-xs font-medium text-zinc-400 uppercase">Description</dt>
          <dd className="mt-0.5 text-sm">{agent.description}</dd>
        </div>
        <div>
          <dt className="text-xs font-medium text-zinc-400 uppercase">Model Tier</dt>
          <dd className="mt-0.5">
            <span className="text-xs px-2 py-0.5 bg-surface-container-high border-2 border-black">
              {agent.model}
            </span>
          </dd>
        </div>
        <div>
          <dt className="text-xs font-medium text-zinc-400 uppercase">Status</dt>
          <dd className="mt-0.5 flex items-center gap-1.5">
            <span className={`status-dot status-${agent.status}`} />
            <span className="text-sm capitalize">{agent.status}</span>
          </dd>
        </div>
        <div>
          <dt className="text-xs font-medium text-zinc-400 uppercase">Tools ({agent.tools.length})</dt>
          <dd className="mt-1 flex flex-wrap gap-1">
            {agent.tools.map((t) => (
              <span
                key={t}
                className="text-xs px-2 py-0.5 bg-surface-container-high border-2 border-black font-mono"
              >
                {t}
              </span>
            ))}
          </dd>
        </div>
      </dl>
    </div>
  );
}
