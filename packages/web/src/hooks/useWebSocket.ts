import { useState, useEffect, useRef, useCallback } from "react";
import type { WSMessage } from "@nexora/shared";

/** 按 taskId 分组的消息记录 */
export type MessagesByTask = Record<string, WSMessage[]>;

interface UseWebSocketReturn {
  /** 是否已连接 */
  connected: boolean;
  /** 按 taskId 分组的消息 */
  messages: MessagesByTask;
  /** 发送原始字符串消息 */
  send: (data: string) => void;
  /** 清除指定 taskId 的消息 */
  clearTask: (taskId: string) => void;
  /** 清除所有消息 */
  clearAll: () => void;
}

/** 最大重连次数 */
const MAX_RECONNECT_ATTEMPTS = 5;

/** 心跳间隔（毫秒） */
const HEARTBEAT_INTERVAL = 30_000;

/**
 * 推算 WebSocket URL：
 * - 开发环境走 Vite proxy：ws://localhost:5173/ws
 * - 生产环境根据当前页面 origin 替换协议
 */
function getWSUrl(): string {
  const loc = window.location;
  const protocol = loc.protocol === "https:" ? "wss:" : "ws:";
  return `${protocol}//${loc.host}/ws`;
}

/**
 * useWebSocket — 连接服务端 WebSocket，自动重连 + 心跳。
 *
 * 返回实时的 WSMessage 流，按 taskId 分组。
 */
export function useWebSocket(): UseWebSocketReturn {
  const [connected, setConnected] = useState(false);
  const [messages, setMessages] = useState<MessagesByTask>({});

  const wsRef = useRef<WebSocket | null>(null);
  const reconnectAttempts = useRef(0);
  const reconnectTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const heartbeatTimer = useRef<ReturnType<typeof setInterval> | null>(null);
  const unmountedRef = useRef(false);

  const clearHeartbeat = useCallback(() => {
    if (heartbeatTimer.current) {
      clearInterval(heartbeatTimer.current);
      heartbeatTimer.current = null;
    }
  }, []);

  const startHeartbeat = useCallback(
    (ws: WebSocket) => {
      clearHeartbeat();
      heartbeatTimer.current = setInterval(() => {
        if (ws.readyState === WebSocket.OPEN) {
          ws.send("ping");
        }
      }, HEARTBEAT_INTERVAL);
    },
    [clearHeartbeat],
  );

  const connect = useCallback(() => {
    if (unmountedRef.current) return;

    const url = getWSUrl();
    const ws = new WebSocket(url);
    wsRef.current = ws;

    ws.onopen = () => {
      if (unmountedRef.current) {
        ws.close();
        return;
      }
      setConnected(true);
      reconnectAttempts.current = 0;
      startHeartbeat(ws);
    };

    ws.onmessage = (evt) => {
      if (unmountedRef.current) return;

      const raw = evt.data;
      // 忽略 pong 心跳响应
      if (raw === "pong") return;

      try {
        const msg = JSON.parse(raw) as WSMessage;
        setMessages((prev) => ({
          ...prev,
          [msg.taskId]: [...(prev[msg.taskId] ?? []), msg],
        }));
      } catch {
        // 无法解析的消息静默忽略
      }
    };

    ws.onclose = () => {
      if (unmountedRef.current) return;
      setConnected(false);
      clearHeartbeat();
      wsRef.current = null;

      // 指数退避重连
      if (reconnectAttempts.current < MAX_RECONNECT_ATTEMPTS) {
        const delay = Math.min(
          1000 * 2 ** reconnectAttempts.current,
          30_000,
        );
        reconnectAttempts.current += 1;
        reconnectTimer.current = setTimeout(connect, delay);
      }
    };

    ws.onerror = () => {
      // onerror 之后会触发 onclose，在 onclose 中处理重连
    };
  }, [startHeartbeat, clearHeartbeat]);

  // 初始连接 & 清理
  useEffect(() => {
    unmountedRef.current = false;
    connect();

    return () => {
      unmountedRef.current = true;
      clearHeartbeat();
      if (reconnectTimer.current) {
        clearTimeout(reconnectTimer.current);
        reconnectTimer.current = null;
      }
      if (wsRef.current) {
        wsRef.current.close();
        wsRef.current = null;
      }
    };
  }, [connect, clearHeartbeat]);

  const send = useCallback((data: string) => {
    if (wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(data);
    }
  }, []);

  const clearTask = useCallback((taskId: string) => {
    setMessages((prev) => {
      const next = { ...prev };
      delete next[taskId];
      return next;
    });
  }, []);

  const clearAll = useCallback(() => {
    setMessages({});
  }, []);

  return { connected, messages, send, clearTask, clearAll };
}
