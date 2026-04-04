import { useState } from "react";
import { SidebarFooter } from "./SidebarFooter";
import { SidebarSection } from "./SidebarSection";

const CHANNELS = [
  { id: "all", name: "all", icon: "#" },
  { id: "etn-project", name: "ETN项目会", icon: "#", active: true },
  { id: "etn-marketing", name: "ETN营销", icon: "#" },
  { id: "etn-telegram", name: "ETN电报开发", icon: "#", badge: 1 },
];

const AGENTS = [
  { id: "coder", name: "ETN程序员", desc: "专门写代码的", status: "online" },
  { id: "pm", name: "ETN产品经理", desc: "专门负责产...", status: "online" },
  { id: "architect", name: "架构师", desc: "负责整体架构", status: "idle" },
  { id: "marketing", name: "ETN营销负责人", status: "online" },
  { id: "ops", name: "ETN运维机器人", desc: "管理脚本...", status: "online" },
  { id: "tester", name: "ETN测试", status: "idle" },
];

const HUMANS = [
  { id: "owen", name: "OwenXu", isSelf: true },
];

export function Sidebar() {
  const [channelsOpen, setChannelsOpen] = useState(true);
  const [threadsOpen, setThreadsOpen] = useState(false);
  const [agentsOpen, setAgentsOpen] = useState(true);
  const [humansOpen, setHumansOpen] = useState(true);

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
        <button className="flex-1 thick-border-r bg-white py-1">
          <span className="material-symbols-outlined text-xl">chat</span>
        </button>
        <button className="flex-1 bg-white py-1 thick-border-l-0">
          <span className="material-symbols-outlined text-xl">tv</span>
        </button>
      </div>

      {/* Scrollable Navigation */}
      <nav className="flex-1 overflow-y-auto">
        {/* Channels */}
        <SidebarSection
          title="Channels"
          count={CHANNELS.length}
          open={channelsOpen}
          onToggle={() => setChannelsOpen(!channelsOpen)}
          onAdd={() => {}}
        >
          {CHANNELS.map((ch) => (
            <a
              key={ch.id}
              href={`#/channel/${ch.id}`}
              className={
                ch.active
                  ? "px-6 py-1 flex items-center gap-2 bg-active-pink text-white font-bold thick-border-y"
                  : "px-6 py-1 flex items-center gap-2 hover:bg-black/5 font-medium"
              }
            >
              <span className="text-sm">{ch.icon}</span>
              <span>{ch.name}</span>
              {ch.badge && (
                <span className="ml-auto bg-pink-500 text-white text-[10px] px-1.5 font-bold">
                  {ch.badge}
                </span>
              )}
            </a>
          ))}
        </SidebarSection>

        {/* Threads */}
        <SidebarSection
          title="Threads"
          count={16}
          open={threadsOpen}
          onToggle={() => setThreadsOpen(!threadsOpen)}
          hasNotification
        />

        {/* Agents */}
        <SidebarSection
          title="Agents"
          count={AGENTS.length}
          open={agentsOpen}
          onToggle={() => setAgentsOpen(!agentsOpen)}
          onAdd={() => {}}
        >
          {AGENTS.map((agent) => (
            <div
              key={agent.id}
              className="px-6 py-1 flex items-center gap-2 text-sm cursor-pointer hover:bg-black/5"
            >
              <div
                className={`w-2.5 h-2.5 border border-black ${
                  agent.status === "online"
                    ? "bg-green-400"
                    : "bg-yellow-400"
                }`}
              />
              <span className="font-medium">{agent.name}</span>
              {agent.desc && (
                <span className="text-[10px] opacity-60">{agent.desc}</span>
              )}
            </div>
          ))}
        </SidebarSection>

        {/* Humans */}
        <SidebarSection
          title="Humans"
          count={HUMANS.length}
          open={humansOpen}
          onToggle={() => setHumansOpen(!humansOpen)}
          onAdd={() => {}}
        >
          {HUMANS.map((human) => (
            <div
              key={human.id}
              className="px-6 py-1 flex items-center gap-2 text-sm cursor-pointer hover:bg-black/5"
            >
              <div className="w-5 h-5 bg-avatar-purple border border-black flex items-center justify-center">
                <span className="material-symbols-outlined text-xs">
                  person
                </span>
              </div>
              <span className="font-medium">
                {human.name}
                {human.isSelf && (
                  <span className="text-[10px] opacity-60 ml-1">(you)</span>
                )}
              </span>
            </div>
          ))}
        </SidebarSection>
      </nav>

      <SidebarFooter />
    </aside>
  );
}
