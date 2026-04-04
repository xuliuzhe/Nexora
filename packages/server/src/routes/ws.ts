import type { WSMessage } from "@nexora/shared";
import type { ServerWebSocket } from "bun";

const connections = new Set<ServerWebSocket<unknown>>();

/** Channel subscriptions: ws → Set of channelIds */
const subscriptions = new Map<ServerWebSocket<unknown>, Set<string>>();

export const websocketHandler = {
  open(ws: ServerWebSocket<unknown>) {
    connections.add(ws);
    subscriptions.set(ws, new Set());
    console.log(`[ws] 客户端已连接 (当前连接数: ${connections.size})`);
  },

  message(ws: ServerWebSocket<unknown>, message: string | Buffer) {
    const msg = typeof message === "string" ? message : message.toString();

    if (msg === "ping") {
      ws.send("pong");
      return;
    }

    try {
      const parsed = JSON.parse(msg);
      if (parsed.type === "subscribe" && Array.isArray(parsed.channelIds)) {
        const subs = subscriptions.get(ws) ?? new Set();
        for (const id of parsed.channelIds) subs.add(id);
        subscriptions.set(ws, subs);
      } else if (parsed.type === "unsubscribe" && Array.isArray(parsed.channelIds)) {
        const subs = subscriptions.get(ws);
        if (subs) {
          for (const id of parsed.channelIds) subs.delete(id);
        }
      }
    } catch {
      // Not JSON, ignore
    }
  },

  close(ws: ServerWebSocket<unknown>, code: number, reason: string) {
    connections.delete(ws);
    subscriptions.delete(ws);
    console.log(`[ws] 客户端已断开 (code=${code}, 当前连接数: ${connections.size})`);
  },
};

export function broadcast(msg: WSMessage): void {
  const data = JSON.stringify(msg);
  for (const ws of connections) {
    try {
      ws.send(data);
    } catch {
      // Silent fail
    }
  }
}

export function getConnectionCount(): number {
  return connections.size;
}
