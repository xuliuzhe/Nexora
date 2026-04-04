import { NavLink } from "react-router";

interface AgentTabsProps {
  agentName: string;
  activeTab: string;
}

const tabs = [
  { key: "chat", label: "Chat" },
  { key: "workspace", label: "Workspace" },
  { key: "skills", label: "Skills" },
  { key: "profile", label: "Profile" },
];

export function AgentTabs({ agentName, activeTab }: AgentTabsProps) {
  return (
    <div className="px-5 border-b-2 border-black flex gap-0">
      {tabs.map((tab) => {
        const to = tab.key === "chat"
          ? `/agents/${agentName}`
          : `/agents/${agentName}/${tab.key}`;
        return (
          <NavLink
            key={tab.key}
            to={to}
            end={tab.key === "chat"}
            className={`px-3 py-2 text-sm font-medium border-b-2 transition-colors ${
              activeTab === tab.key
                ? "border-primary-container text-on-surface"
                : "border-transparent text-black/40 hover:text-on-surface"
            }`}
          >
            {tab.label}
          </NavLink>
        );
      })}
    </div>
  );
}
