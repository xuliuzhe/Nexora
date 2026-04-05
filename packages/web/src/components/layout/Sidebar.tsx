import { useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router";
import { useApp } from "../../App";
import { useThreads } from "../../hooks/useThreads";
import { AgentAvatar } from "../chat/AgentAvatar";
import { CreateAgentModal } from "../modals/CreateAgentModal";
import { CreateChannelModal } from "../modals/CreateChannelModal";
import { SidebarFooter } from "./SidebarFooter";
import { SidebarSection } from "./SidebarSection";

function formatRelativeTime(iso: string): string {
  const diff = Date.now() - new Date(iso).getTime();
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  return `${days}d ago`;
}

export function Sidebar() {
  const { channels, agents, refreshChannels, refreshAgents, onWS } = useApp();
  const [showCreateChannel, setShowCreateChannel] = useState(false);
  const [showCreateAgent, setShowCreateAgent] = useState(false);
  const { channelId } = useParams();
  const navigate = useNavigate();

  const [channelsOpen, setChannelsOpen] = useState(true);
  const [dmsOpen, setDmsOpen] = useState(true);
  const [threadsOpen, setThreadsOpen] = useState(false);
  const [agentsOpen, setAgentsOpen] = useState(true);
  const [humansOpen, setHumansOpen] = useState(true);

  const { threads, handleWS: threadsWS } = useThreads();

  // Wire WS handler for thread updates
  useEffect(() => onWS(threadsWS), [onWS, threadsWS]);

  const regularChannels = channels.filter((c) => c.type === "channel");
  const dmChannels = channels.filter((c) => c.type === "dm");

  return (
    <aside className="w-[260px] shrink-0 bg-sidebar-bg thick-border-r flex flex-col h-full z-40">
      {/* Profile Header */}
      <div className="p-4 thick-border-b">
        <button className="w-full flex items-center justify-between px-3 py-2 bg-black text-white font-bold text-lg">
          <span>OwenXu</span>
          <span className="material-symbols-outlined">expand_more</span>
        </button>
      </div>

      {/* Quick Actions */}
      <div className="flex px-4 mt-4 mb-4">
        <button className="flex-1 thick-border bg-white py-1 border-r-0">
          <span className="material-symbols-outlined text-xl">chat</span>
        </button>
        <button className="flex-1 thick-border bg-white py-1">
          <span className="material-symbols-outlined text-xl">tv</span>
        </button>
      </div>

      {/* Scrollable Navigation */}
      <nav className="flex-1 overflow-y-auto">
        {/* Channels */}
        <SidebarSection
          title="Channels"
          count={regularChannels.length}
          open={channelsOpen}
          onToggle={() => setChannelsOpen(!channelsOpen)}
          onAdd={() => setShowCreateChannel(true)}
        >
          {regularChannels.map((ch) => {
            const isActive =
              ch.id === channelId || (!channelId && ch === regularChannels[0]);
            return (
              <button
                key={ch.id}
                onClick={() => navigate(`/channel/${ch.id}`)}
                className={`w-full text-left px-6 py-1 flex items-center gap-2 ${
                  isActive
                    ? "bg-active-pink text-white font-bold thick-border-y"
                    : "hover:bg-black/5 font-medium"
                }`}
              >
                <span className="text-sm">#</span>
                <span className="truncate">{ch.name}</span>
              </button>
            );
          })}
        </SidebarSection>

        {/* DMs */}
        {dmChannels.length > 0 && (
          <SidebarSection
            title="Direct Messages"
            count={dmChannels.length}
            open={dmsOpen}
            onToggle={() => setDmsOpen(!dmsOpen)}
          >
            {dmChannels.map((ch) => {
              const isActive = ch.id === channelId;
              const agentName =
                ch.members.find((m) => m !== "user") ??
                ch.name;
              return (
                <button
                  key={ch.id}
                  onClick={() => navigate(`/channel/${ch.id}`)}
                  className={`w-full text-left px-4 py-1 flex items-center gap-2 ${
                    isActive
                      ? "bg-active-pink text-white font-bold thick-border-y"
                      : "hover:bg-black/5 font-medium"
                  }`}
                >
                  <AgentAvatar name={agentName} size={20} />
                  <span className="truncate text-sm">{agentName}</span>
                </button>
              );
            })}
          </SidebarSection>
        )}

        {/* Threads */}
        <SidebarSection
          title="Threads"
          count={threads.length}
          open={threadsOpen}
          onToggle={() => setThreadsOpen(!threadsOpen)}
        >
          {threads.map((thread) => (
            <button
              key={thread.parentMessage.id}
              onClick={() => navigate(`/channel/${thread.channelId}`)}
              className="w-full text-left px-4 py-2 hover:bg-black/5"
            >
              <div className="flex items-center gap-2 text-[10px] opacity-60">
                <span>#{thread.channelName}</span>
                <span>·</span>
                <span>{formatRelativeTime(thread.lastReplyAt)}</span>
              </div>
              <div className="text-xs font-medium truncate mt-0.5">
                {thread.parentMessage.content}
              </div>
              <div className="text-[10px] opacity-50 mt-0.5">
                {thread.replyCount} {thread.replyCount === 1 ? "reply" : "replies"}
              </div>
            </button>
          ))}
        </SidebarSection>

        {/* Agents */}
        <SidebarSection
          title="Agents"
          count={agents.length}
          open={agentsOpen}
          onToggle={() => setAgentsOpen(!agentsOpen)}
          onAdd={() => setShowCreateAgent(true)}
        >
          {agents.map((agent) => {
            return (
              <button
                key={agent.dirName}
                onClick={() => navigate(`/agent/${agent.dirName}`)}
                className="w-full text-left px-4 py-1 flex items-center gap-2 text-sm cursor-pointer hover:bg-black/5"
              >
                <div
                  className={`w-2.5 h-2.5 border border-black ${
                    agent.status === "busy" ? "bg-yellow-400" : "bg-green-400"
                  }`}
                />
                <span className="font-medium truncate">{agent.name}</span>
                {agent.description && (
                  <span className="text-[10px] opacity-60 truncate">
                    {agent.description.slice(0, 12)}
                  </span>
                )}
              </button>
            );
          })}
        </SidebarSection>

        {/* Humans */}
        <SidebarSection
          title="Humans"
          count={1}
          open={humansOpen}
          onToggle={() => setHumansOpen(!humansOpen)}
          onAdd={() => {}}
        >
          <div className="px-6 py-1 flex items-center gap-2 text-sm cursor-pointer hover:bg-black/5">
            <div className="w-5 h-5 bg-avatar-purple border border-black flex items-center justify-center">
              <span className="material-symbols-outlined text-xs">person</span>
            </div>
            <span className="font-medium">
              OwenXu
              <span className="text-[10px] opacity-60 ml-1">(you)</span>
            </span>
          </div>
        </SidebarSection>
      </nav>

      <SidebarFooter />
      {showCreateChannel && (
        <CreateChannelModal
          agents={agents}
          onClose={() => setShowCreateChannel(false)}
          onCreated={() => refreshChannels()}
        />
      )}
      {showCreateAgent && (
        <CreateAgentModal
          onClose={() => setShowCreateAgent(false)}
          onCreated={() => refreshAgents()}
        />
      )}
    </aside>
  );
}
