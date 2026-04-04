import type { AgentExecutor } from "../services/agentExecutor.js";
import type { AgentRegistry } from "../agent/registry.js";
import type { ChannelService } from "../services/channelService.js";
import type { ChannelStore } from "../storage/channel.js";
import type { LarkListener, LarkMessage } from "./listener.js";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface LarkBridgeOptions {
  listener: LarkListener;
  agentExecutor: AgentExecutor;
  agentRegistry: AgentRegistry;
  channelService: ChannelService;
  channelStore: ChannelStore;
}

// ---------------------------------------------------------------------------
// LarkBridge
// ---------------------------------------------------------------------------

/**
 * 飞书消息桥接：监听飞书消息 -> 路由到 Agent -> 回复飞书。
 *
 * 桥接流程：
 * 1. 收到飞书消息 (LarkListener onMessage)
 * 2. 创建或查找对应的 channel（以 chatId 为标识）
 * 3. 通过 channelService.sendMessage() 处理消息并获取回复
 * 4. 通过 lark-cli im 回复飞书
 */
export class LarkBridge {
  private options: LarkBridgeOptions | null = null;

  /**
   * chatId -> channelId 映射缓存
   */
  private chatChannels = new Map<string, string>();

  /**
   * 启动桥接。
   */
  async start(options: LarkBridgeOptions): Promise<void> {
    this.options = options;

    await options.listener.start({
      onMessage: (msg) => this.handleMessage(msg),
      onError: (err) =>
        console.error("[LarkBridge] 监听器错误:", err.message),
    });
  }

  /**
   * 停止桥接。
   */
  stop(): void {
    this.options?.listener.stop();
    this.options = null;
    this.chatChannels.clear();
  }

  // -------------------------------------------------------------------------
  // Internal
  // -------------------------------------------------------------------------

  private async handleMessage(msg: LarkMessage): Promise<void> {
    if (!this.options) return;
    const { channelService, channelStore } = this.options;
    try {
      const channelId = await this.getOrCreateChannel(channelStore, msg.chatId);
      const reply = await channelService.sendMessage(channelId, msg.content);
      const replyContent = reply?.content ?? "";
      await this.replyToLark(msg, replyContent);
    } catch (err) {
      console.error("[LarkBridge] 处理消息失败:", err instanceof Error ? err.message : err);
    }
  }

  private async getOrCreateChannel(
    channelStore: ChannelStore,
    chatId: string,
  ): Promise<string> {
    const existing = this.chatChannels.get(chatId);
    if (existing) return existing;

    const channel = await channelStore.create({
      name: `lark:${chatId}`,
      type: "dm",
      members: ["user", "router"],
    });
    this.chatChannels.set(chatId, channel.id);
    return channel.id;
  }

  private async replyToLark(
    msg: LarkMessage,
    text: string,
  ): Promise<void> {
    try {
      const proc = Bun.spawn(
        [
          "lark-cli",
          "im",
          "+messages-reply",
          "--message-id",
          msg.messageId,
          "--text",
          text,
          "--format",
          "json",
        ],
        { stdout: "pipe", stderr: "pipe" },
      );

      const exitCode = await proc.exited;
      if (exitCode !== 0) {
        const stderr = await new Response(proc.stderr).text();
        console.warn("[LarkBridge] 回复飞书失败:", stderr);
      }
    } catch (err) {
      console.warn(
        "[LarkBridge] 回复飞书异常:",
        err instanceof Error ? err.message : err,
      );
    }
  }
}
