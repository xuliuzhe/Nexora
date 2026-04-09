import { useCallback, useEffect, useState } from "react";
import type { WSMessage } from "./useWebSocket";

const STORAGE_KEY = "nexora:lastRead";

/** 从 localStorage 读取各频道最后已读时间 */
function loadLastRead(): Record<string, number> {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

/** 保存到 localStorage */
function saveLastRead(data: Record<string, number>) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
}

export function useUnreadCounts() {
  // channelId -> unread count
  const [unreadCounts, setUnreadCounts] = useState<Record<string, number>>({});
  // channelId -> last read timestamp (ms)
  const [lastRead, setLastRead] = useState<Record<string, number>>(loadLastRead);

  /** 标记频道为已读 */
  const markAsRead = useCallback((channelId: string) => {
    const now = Date.now();
    setLastRead((prev) => {
      const next = { ...prev, [channelId]: now };
      saveLastRead(next);
      return next;
    });
    setUnreadCounts((prev) => {
      if (!prev[channelId]) return prev;
      const next = { ...prev };
      delete next[channelId];
      return next;
    });
  }, []);

  /** 处理 WS 新消息 - 增加未读计数 */
  const handleWS = useCallback(
    (wsMsg: WSMessage) => {
      if (wsMsg.type === "channel_message") {
        const { channelId, message } = wsMsg;
        // 忽略 thread 回复
        if (message.threadId) return;
        // 忽略用户自己发的消息
        if (message.author.type === "user") return;

        const msgTime = new Date(message.createdAt).getTime();
        const channelLastRead = lastRead[channelId] || 0;

        // 只有比已读时间更新的消息才算未读
        if (msgTime > channelLastRead) {
          setUnreadCounts((prev) => ({
            ...prev,
            [channelId]: (prev[channelId] || 0) + 1,
          }));
        }
      }
    },
    [lastRead],
  );

  return { unreadCounts, markAsRead, handleWS };
}
