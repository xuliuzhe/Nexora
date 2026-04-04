import { useState, useEffect, useCallback } from "react";
import { api } from "./api";

export interface ThreadSummary {
  parentMessage: {
    id: string;
    content: string;
    sender: { type: "user" | "agent"; name: string };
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
    (msg: { type: string; data: unknown }) => {
      if (
        msg.type === "channel_message" &&
        (msg.data as { parentId?: string })?.parentId
      ) {
        refresh();
      }
    },
    [refresh],
  );

  return { threads, loading, refresh, handleWS };
}
