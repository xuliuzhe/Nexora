import type { AgentInfo } from "../../stores/WorkspaceProvider";

interface AgentSkillsProps {
  agent: AgentInfo;
}

export function AgentSkills({ agent }: AgentSkillsProps) {
  return (
    <div className="p-5">
      <h3 className="text-sm font-semibold mb-3">Available Tools ({agent.tools.length})</h3>
      {agent.tools.length === 0 ? (
        <p className="text-sm text-black/40">No tools configured</p>
      ) : (
        <div className="grid grid-cols-2 gap-2">
          {agent.tools.map((tool) => (
            <div key={tool} className="px-3 py-2 border-2 border-black text-sm">
              <span className="font-mono text-xs">{tool}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
