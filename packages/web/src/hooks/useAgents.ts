import { useCallback, useEffect, useState } from "react";
import { api } from "./api";
import type { WSMessage } from "./useWebSocket";

export interface AgentInfo {
  dirName: string;
  name: string;
  displayName?: string; // 显示名称（中文等）
  description: string;
  skills: string[];
  model: "cheap" | "standard" | "expensive";
  instructions: string;
  memory: string;
  status: "idle" | "busy";
}

interface LoadedAgent {
  dirName: string;
  config: {
    name: string;
    displayName?: string;
    description: string;
    skills: string[];
    model: "cheap" | "standard" | "expensive";
  };
  instructions: string;
  memory: string;
}

export function useAgents() {
  const [agents, setAgents] = useState<AgentInfo[]>([]);
  const [loading, setLoading] = useState(true);

  const refresh = useCallback(async () => {
    try {
      const data = await api<LoadedAgent[]>("/agents");
      setAgents(
        data.map((a) => ({
          dirName: a.dirName,
          name: a.config.name,
          displayName: a.config.displayName,
          description: a.config.description,
          skills: a.config.skills,
          model: a.config.model,
          instructions: a.instructions,
          memory: a.memory,
          status: "idle" as const,
        })),
      );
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
      const { agentName, status } = wsMsg;
      setAgents((prev) =>
        prev.map((a) =>
          a.dirName === agentName || a.name === agentName
            ? { ...a, status: status === "busy" ? "busy" : "idle" }
            : a,
        ),
      );
    }
  }, []);

  return { agents, loading, handleWS, refresh };
}
