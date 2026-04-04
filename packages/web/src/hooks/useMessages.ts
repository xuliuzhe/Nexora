import { useCallback, useEffect, useState } from "react";
import { api, apiPost } from "./api";
import type { WSMessage } from "./useWebSocket";

export interface ChannelMessage {
  id: string;
  channelId: string;
  parentId?: string;
  sender: { type: "user" | "agent"; name: string };
  content: string;
  mentions: string[];
  role: "user" | "assistant" | "system" | "tool";
  createdAt: string;
  replyCount?: number;
}

export function useMessages(channelId: string | undefined) {
  const [messages, setMessages] = useState<ChannelMessage[]>([]);
  const [loading, setLoading] = useState(true);

  const refresh = useCallback(async () => {
    if (!channelId) return;
    setLoading(true);
    try {
      const data = await api<ChannelMessage[]>(
        `/channels/${channelId}/messages`,
      );
      setMessages(data);
    } catch (err) {
      console.error("Failed to fetch messages:", err);
    } finally {
      setLoading(false);
    }
  }, [channelId]);

  useEffect(() => {
    refresh();
  }, [refresh]);

  const sendMessage = useCallback(
    async (content: string, asTask = false) => {
      if (!channelId) return;
      const msg = await apiPost<ChannelMessage>(
        `/channels/${channelId}/messages`,
        { content, asTask },
      );
      setMessages((prev) => [...prev, msg]);
      return msg;
    },
    [channelId],
  );

  const handleWS = useCallback(
    (wsMsg: WSMessage) => {
      if (
        wsMsg.type === "channel_message" &&
        wsMsg.taskId === channelId
      ) {
        const msg = wsMsg.data as ChannelMessage;
        // Only add main messages (no parentId)
        if (!msg.parentId) {
          setMessages((prev) => {
            if (prev.some((m) => m.id === msg.id)) return prev;
            return [...prev, msg];
          });
        }
      }
    },
    [channelId],
  );

  return { messages, loading, sendMessage, handleWS, refresh };
}
