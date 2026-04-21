import { createContext, useContext, useEffect } from "react";
import { Route, Routes } from "react-router";
import { AppLayout } from "./components/layout/AppLayout";
import { useAgents, type AgentInfo } from "./hooks/useAgents";
import { useChannels, type ChannelMeta } from "./hooks/useChannels";
import { useUnreadCounts } from "./hooks/useUnreadCounts";
import { useWebSocket, type WSMessage } from "./hooks/useWebSocket";
import { ChannelPage } from "./pages/ChannelPage";
import { DashboardPage } from "./pages/DashboardPage";
import { AgentPage } from "./pages/agent/AgentPage";
import { SkillsPage } from "./pages/skills/SkillsPage";
import { SettingsPage } from "./pages/SettingsPage";

interface AppCtx {
  channels: ChannelMeta[];
  agents: AgentInfo[];
  channelsLoading: boolean;
  agentsLoading: boolean;
  wsConnected: boolean;
  unreadCounts: Record<string, number>;
  markChannelAsRead: (channelId: string) => void;
  onWS: (fn: (msg: WSMessage) => void) => () => void;
  refreshChannels: () => Promise<void>;
  refreshAgents: () => Promise<void>;
}

const AppContext = createContext<AppCtx>(null!);
export const useApp = () => useContext(AppContext);

export default function App() {
  const ws = useWebSocket();
  const { channels, loading: chLoading, refresh: refreshCh } = useChannels();
  const {
    agents,
    loading: agLoading,
    handleWS: agWS,
    refresh: agRefresh,
  } = useAgents();
  const {
    unreadCounts,
    markAsRead,
    handleWS: unreadWS,
  } = useUnreadCounts();

  // Subscribe to all channels when they load
  useEffect(() => {
    if (channels.length > 0) {
      ws.subscribe(channels.map((c) => c.id));
    }
  }, [channels, ws.subscribe]);

  // Route agent_status events
  useEffect(() => ws.onMessage(agWS), [ws.onMessage, agWS]);

  // Route unread count events
  useEffect(() => ws.onMessage(unreadWS), [ws.onMessage, unreadWS]);

  const ctx: AppCtx = {
    channels,
    agents,
    channelsLoading: chLoading,
    agentsLoading: agLoading,
    wsConnected: ws.connected,
    unreadCounts,
    markChannelAsRead: markAsRead,
    onWS: ws.onMessage,
    refreshChannels: refreshCh,
    refreshAgents: agRefresh,
  };

  return (
    <AppContext value={ctx}>
      <Routes>
        <Route element={<AppLayout />}>
          <Route index element={<DashboardPage />} />
          <Route path="dashboard" element={<DashboardPage />} />
          <Route path="channel/:channelId" element={<ChannelPage />} />
          <Route path="agent/:agentName" element={<AgentPage />} />
          <Route path="skills" element={<SkillsPage />} />
          <Route path="settings" element={<SettingsPage />} />
        </Route>
      </Routes>
    </AppContext>
  );
}
