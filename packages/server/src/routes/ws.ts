import type { WSMessage } from "@nexora/shared";
import type { ServerWebSocket } from "bun";

/**
 * WebSocket 连接管理和广播。
 *
 * 使用 Bun 原生 WebSocket API，因为 Hono 的 createBunWebSocket
 * 在不同版本间 API 不稳定。Bun 原生方式最可靠。
 *
 * 用法：在 Bun.serve 的 export default 中设置 websocket 字段。
 */

/** 所有活跃的 WebSocket 连接 */
const connections = new Set<ServerWebSocket<unknown>>();

/** 心跳间隔（毫秒） */
const HEARTBEAT_INTERVAL = 30_000;

/** WebSocket handler，传给 Bun.serve 的 websocket 字段 */
export const websocketHandler = {
  open(ws: ServerWebSocket<unknown>) {
    connections.add(ws);
    console.log(
      `[ws] 客户端已连接 (当前连接数: ${connections.size})`,
    );
  },

  message(ws: ServerWebSocket<unknown>, message: string | Buffer) {
    const msg = typeof message === "string" ? message : message.toString();

    // 心跳 ping/pong
    if (msg === "ping") {
      ws.send("pong");
      return;
    }

    // 未来可以在这里处理客户端发来的其他消息
  },

  close(ws: ServerWebSocket<unknown>, code: number, reason: string) {
    connections.delete(ws);
    console.log(
      `[ws] 客户端已断开 (code=${code}, 当前连接数: ${connections.size})`,
    );
  },
};

/**
 * 广播 WSMessage 到所有已连接的客户端。
 */
export function broadcast(msg: WSMessage): void {
  const data = JSON.stringify(msg);
  for (const ws of connections) {
    try {
      ws.send(data);
    } catch {
      // 发送失败时静默忽略，连接会在 close 事件中清理
    }
  }
}

/**
 * 获取当前活跃连接数。
 */
export function getConnectionCount(): number {
  return connections.size;
}
