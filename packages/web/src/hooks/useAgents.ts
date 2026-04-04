import { useCallback, useEffect, useState } from "react";
import { api } from "./api";
import type { WSMessage } from "./useWebSocket";

export interface AgentInfo {
  name: string;
  description: string;
  model: "cheap" | "expensive";
  tools: string[];
  status: "online" | "busy" | "offline";
}

export function useAgents() {
  const [agents, setAgents] = useState<AgentInfo[]>([]);
  const [loading, setLoading] = useState(true);

  const refresh = useCallback(async () => {
    try {
      const data = await api<AgentInfo[]>("/agents");
      setAgents(data);
    } catch (err) {
      console.error("Failed to fetch agents:", err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh]);

  const handleWS = useCallback((wsMsg: WSMessage) => {
    if (wsMsg.type === "agent_status") {
      const { name, status } = wsMsg.data as {
        name: string;
        status: AgentInfo["status"];
      };
      setAgents((prev) =>
        prev.map((a) => (a.name === name ? { ...a, status } : a)),
      );
    }
  }, []);

  return { agents, loading, handleWS, refresh };
}
