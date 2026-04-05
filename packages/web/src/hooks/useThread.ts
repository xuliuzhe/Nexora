import { useCallback, useEffect, useState } from "react";
import { api, apiPost } from "./api";
import type { WSMessage } from "./useWebSocket";
import type { Message } from "./useMessages";

export function useThread(
  channelId: string | undefined,
  parentId: string | undefined,
) {
  const [replies, setReplies] = useState<Message[]>([]);
  const [loading, setLoading] = useState(false);

  const refresh = useCallback(async () => {
    if (!channelId || !parentId) return;
    setLoading(true);
    try {
      const data = await api<Message[]>(
        `/channels/${channelId}/threads/${parentId}`,
      );
      setReplies(data);
    } catch (err) {
      console.error("Failed to fetch thread:", err);
    } finally {
      setLoading(false);
    }
  }, [channelId, parentId]);

  useEffect(() => {
    refresh();
  }, [refresh]);

  const sendReply = useCallback(
    async (content: string) => {
      if (!channelId || !parentId) return;
      const msg = await apiPost<Message>(
        `/channels/${channelId}/threads/${parentId}`,
        { content },
      );
      setReplies((prev) => [...prev, msg]);
      return msg;
    },
    [channelId, parentId],
  );

  const handleWS = useCallback(
    (wsMsg: WSMessage) => {
      if (wsMsg.type === "channel_message" && wsMsg.channelId === channelId) {
        const msg = wsMsg.message;
        if (msg.threadId === parentId) {
          setReplies((prev) => {
            if (prev.some((m) => m.id === msg.id)) return prev;
            return [...prev, msg];
          });
        }
      }
    },
    [channelId, parentId],
  );

  return { replies, loading, sendReply, handleWS, refresh };
}
