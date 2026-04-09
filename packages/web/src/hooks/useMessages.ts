import { useCallback, useEffect, useState } from "react";
import { api, apiPost } from "./api";
import type { WSMessage } from "./useWebSocket";

export interface Message {
  id: string;
  channelId: string;
  threadId?: string;
  author: {
    type: "user" | "agent" | "system";
    name: string;
    displayName?: string;
    description?: string;
  };
  content: string;
  messageType: "text" | "handoff" | "summary" | "system" | "delegate" | "delegate_result";
  mentions: string[];
  metadata?: {
    handoffTo?: string;
    handoffFrom?: string;
    handoffReason?: string;
    taskId?: string;
    delegatedBy?: string;
    delegateDepth?: number;
    fullTask?: string;
  };
  createdAt: string;
}

export function useMessages(channelId: string | undefined) {
  const [messages, setMessages] = useState<Message[]>([]);
  const [loading, setLoading] = useState(true);

  const refresh = useCallback(async () => {
    if (!channelId) return;
    setLoading(true);
    try {
      const data = await api<Message[]>(`/channels/${channelId}/messages`);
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
      const msg = await apiPost<Message>(`/channels/${channelId}/messages`, {
        content,
        asTask,
      });
      setMessages((prev) => {
        if (prev.some((m) => m.id === msg.id)) return prev;
        return [...prev, msg];
      });
      return msg;
    },
    [channelId],
  );

  const handleWS = useCallback(
    (wsMsg: WSMessage) => {
      if (wsMsg.type === "channel_message" && wsMsg.channelId === channelId) {
        const msg = wsMsg.message;
        // Only add main messages (no threadId)
        if (!msg.threadId) {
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
