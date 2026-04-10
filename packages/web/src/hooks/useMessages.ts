import { useCallback, useEffect, useMemo, useState } from "react";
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
    streaming?: boolean;
  };
  createdAt: string;
}

export function useMessages(channelId: string | undefined) {
  const [messages, setMessages] = useState<Message[]>([]);
  const [loading, setLoading] = useState(true);
  // Track streaming content separately for performance
  const [streamingContent, setStreamingContent] = useState<Map<string, string>>(new Map());

  const refresh = useCallback(async () => {
    if (!channelId) return;
    setLoading(true);
    try {
      const data = await api<Message[]>(`/channels/${channelId}/messages`);
      setMessages(data);
      setStreamingContent(new Map());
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
      if (!("channelId" in wsMsg) || wsMsg.channelId !== channelId) return;

      switch (wsMsg.type) {
        case "channel_message": {
          const msg = wsMsg.message;
          // Only add main messages (no threadId)
          if (!msg.threadId) {
            setMessages((prev) => {
              if (prev.some((m) => m.id === msg.id)) return prev;
              return [...prev, msg as Message];
            });
          }
          break;
        }

        case "message_start": {
          // Create placeholder message for streaming
          const placeholder: Message = {
            id: wsMsg.messageId,
            channelId: channelId!,
            threadId: wsMsg.threadId,
            author: wsMsg.author,
            content: "",
            messageType: "text",
            mentions: [],
            createdAt: new Date().toISOString(),
            metadata: { streaming: true },
          };
          // Only add main messages
          if (!wsMsg.threadId) {
            setMessages((prev) => {
              if (prev.some((m) => m.id === wsMsg.messageId)) return prev;
              return [...prev, placeholder];
            });
          }
          setStreamingContent((prev) => new Map(prev).set(wsMsg.messageId, ""));
          break;
        }

        case "message_delta": {
          // Append delta to streaming content
          setStreamingContent((prev) => {
            const newMap = new Map(prev);
            const current = newMap.get(wsMsg.messageId) ?? "";
            newMap.set(wsMsg.messageId, current + wsMsg.delta);
            return newMap;
          });
          break;
        }

        case "message_complete": {
          // Update message content and clear streaming state
          setMessages((prev) =>
            prev.map((m) =>
              m.id === wsMsg.messageId
                ? { ...m, content: wsMsg.content, metadata: { ...m.metadata, streaming: false } }
                : m,
            ),
          );
          setStreamingContent((prev) => {
            const newMap = new Map(prev);
            newMap.delete(wsMsg.messageId);
            return newMap;
          });
          break;
        }
      }
    },
    [channelId],
  );

  // Merge streaming content into messages for rendering
  const messagesWithStreaming = useMemo(() => {
    if (streamingContent.size === 0) return messages;
    return messages.map((m) => {
      const streamContent = streamingContent.get(m.id);
      if (streamContent !== undefined) {
        return { ...m, content: streamContent };
      }
      return m;
    });
  }, [messages, streamingContent]);

  return { messages: messagesWithStreaming, loading, sendMessage, handleWS, refresh };
}
