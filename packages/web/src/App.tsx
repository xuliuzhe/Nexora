import { createContext, useContext, useEffect } from "react";
import { Route, Routes } from "react-router";
import { AppLayout } from "./components/layout/AppLayout";
import { useAgents, type AgentInfo } from "./hooks/useAgents";
import { useChannels, type ChannelMeta } from "./hooks/useChannels";
import { useWebSocket, type WSMessage } from "./hooks/useWebSocket";
import { ChannelPage } from "./pages/ChannelPage";
import { AgentPage } from "./pages/agent/AgentPage";

interface AppCtx {
  channels: ChannelMeta[];
  agents: AgentInfo[];
  channelsLoading: boolean;
  agentsLoading: boolean;
  wsConnected: boolean;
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

  // Subscribe to all channels when they load
  useEffect(() => {
    if (channels.length > 0) {
      ws.subscribe(channels.map((c) => c.id));
    }
  }, [channels, ws.subscribe]);

  // Route agent_status events
  useEffect(() => ws.onMessage(agWS), [ws.onMessage, agWS]);

  const ctx: AppCtx = {
    channels,
    agents,
    channelsLoading: chLoading,
    agentsLoading: agLoading,
    wsConnected: ws.connected,
    onWS: ws.onMessage,
    refreshChannels: refreshCh,
    refreshAgents: agRefresh,
  };

  return (
    <AppContext value={ctx}>
      <Routes>
        <Route element={<AppLayout />}>
          <Route index element={<ChannelPage />} />
          <Route path="channel/:channelId" element={<ChannelPage />} />
          <Route path="agent/:agentName" element={<AgentPage />} />
        </Route>
      </Routes>
    </AppContext>
  );
}
