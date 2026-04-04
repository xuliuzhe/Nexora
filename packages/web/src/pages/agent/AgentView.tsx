import { useParams } from "react-router";
import { useMemo } from "react";
import { useWorkspace } from "../../stores/WorkspaceProvider";
import { AgentTopBar } from "./AgentTopBar";
import { AgentTabs } from "./AgentTabs";
import { AgentChat } from "./AgentChat";
import { AgentProfile } from "./AgentProfile";
import { AgentSkills } from "./AgentSkills";
import { AgentWorkspace } from "./AgentWorkspace";

export function AgentView() {
  const { name, tab } = useParams<{ name: string; tab?: string }>();
  const { state } = useWorkspace();

  const activeTab = tab ?? "chat";

  const agent = useMemo(
    () => state.agents.find((a) => a.name === name),
    [state.agents, name],
  );

  const dmChannel = useMemo(
    () => state.channels.find((ch) => ch.type === "dm" && ch.members.includes(name ?? "")),
    [state.channels, name],
  );

  if (!agent || !name) {
    return (
      <div className="flex items-center justify-center h-full text-zinc-400">
        Agent not found
      </div>
    );
  }

  return (
    <div className="flex flex-col h-full">
      <AgentTopBar agent={agent} />
      <AgentTabs agentName={name} activeTab={activeTab} />

      <div className="flex-1 overflow-hidden">
        {activeTab === "chat" && <AgentChat agentName={name} dmChannelId={dmChannel?.id ?? null} />}
        {activeTab === "workspace" && <AgentWorkspace agentName={name} />}
        {activeTab === "skills" && <AgentSkills agent={agent} />}
        {activeTab === "profile" && <AgentProfile agent={agent} />}
      </div>
    </div>
  );
}
