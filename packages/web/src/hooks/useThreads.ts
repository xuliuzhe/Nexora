import { useState, useEffect, useCallback } from "react";
import { api } from "./api";
import type { WSMessage } from "./useWebSocket";

export interface ThreadSummary {
  parentMessage: {
    id: string;
    content: string;
    author: {
      type: "user" | "agent" | "system";
      name: string;
      displayName?: string;
      description?: string;
    };
    createdAt: string;
  };
  channelId: string;
  channelName: string;
  replyCount: number;
  lastReplyAt: string;
}

export function useThreads() {
  const [threads, setThreads] = useState<ThreadSummary[]>([]);
  const [loading, setLoading] = useState(true);

  const refresh = useCallback(async () => {
    try {
      const data = await api<ThreadSummary[]>("/threads?limit=20");
      setThreads(data);
    } catch {
      // ignore fetch errors silently
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh]);

  const handleWS = useCallback(
    (msg: WSMessage) => {
      if (
        msg.type === "channel_message" &&
        msg.message?.threadId
      ) {
        refresh();
      }
    },
    [refresh],
  );

  return { threads, loading, refresh, handleWS };
}
