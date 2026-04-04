import { NavLink } from "react-router";

interface Props {
  channelId: string;
  activeTab: "chat" | "tasks";
}

export function ChannelTabs({ channelId, activeTab }: Props) {
  return (
    <div className="flex items-center gap-4 px-6 py-2 border-b-2 border-black bg-surface">
      <NavLink
        to={`/channels/${channelId}`}
        end
        className={`text-sm font-bold uppercase tracking-wide pb-1 ${
          activeTab === "chat"
            ? "text-black border-b-2 border-primary-container"
            : "text-on-surface/60 hover:text-black"
        }`}
      >
        Chat
      </NavLink>
      <NavLink
        to={`/channels/${channelId}/tasks`}
        className={`text-sm font-bold uppercase tracking-wide pb-1 ${
          activeTab === "tasks"
            ? "text-black border-b-2 border-primary-container"
            : "text-on-surface/60 hover:text-black"
        }`}
      >
        Tasks
      </NavLink>
    </div>
  );
}
