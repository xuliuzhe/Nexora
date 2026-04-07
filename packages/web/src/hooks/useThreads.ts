import { useState, useEffect, useCallback } from "react";
import { api } from "./api";
import type { WSMessage } from "./useWebSocket";
import type { ThreadSummary } from "@nexora/shared";

interface ThreadsResponse {
  threads: ThreadSummary[];
  total: number;
  limit: number;
  offset: number;
}

export function useThreads() {
  const [threads, setThreads] = useState<ThreadSummary[]>([]);
  const [loading, setLoading] = useState(true);

  const refresh = useCallback(async () => {
    try {
      const data = await api<ThreadsResponse>("/threads?limit=20");
      setThreads(data.threads);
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
