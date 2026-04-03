import type { AgentExecutor } from "../services/agentExecutor.js";
import type { AgentRegistry } from "../agent/registry.js";
import type { ChatService } from "../services/chatService.js";
import type { LarkListener, LarkMessage } from "./listener.js";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface LarkBridgeOptions {
  listener: LarkListener;
  agentExecutor: AgentExecutor;
  agentRegistry: AgentRegistry;
  chatService: ChatService;
}

// ---------------------------------------------------------------------------
// LarkBridge
// ---------------------------------------------------------------------------

/**
 * 飞书消息桥接：监听飞书消息 -> 路由到 Agent -> 回复飞书。
 *
 * 桥接流程：
 * 1. 收到飞书消息 (LarkListener onMessage)
 * 2. 创建或查找对应的 conversation（以 chatId 为标识）
 * 3. 保存用户消息到 conversation
 * 4. 获取 router agent 配置
 * 5. 调用 agentExecutor.execute(routerConfig, 消息历史)
 * 6. 保存 assistant 回复
 * 7. 通过 lark-cli im 回复飞书
 */
export class LarkBridge {
  private options: LarkBridgeOptions | null = null;

  /**
   * chatId -> conversationId 映射缓存
   */
  private chatConversations = new Map<string, string>();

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
    this.chatConversations.clear();
  }

  // -------------------------------------------------------------------------
  // Internal
  // -------------------------------------------------------------------------

  private async handleMessage(msg: LarkMessage): Promise<void> {
    if (!this.options) return;

    const { agentExecutor, agentRegistry, chatService } = this.options;

    try {
      // 1. 查找或创建 conversation
      const conversationId = await this.getOrCreateConversation(
        chatService,
        msg.chatId,
      );

      // 2. 保存用户消息
      await chatService.addMessage(conversationId, "user", msg.content);

      // 3. 获取 router agent
      const routerConfig =
        agentRegistry.get("router") ?? agentRegistry.list()[0];
      if (!routerConfig) {
        console.error("[LarkBridge] 无可用的 Agent 配置");
        return;
      }

      // 4. 获取消息历史
      const messages = await chatService.getMessages(conversationId);
      const formattedMessages = messages.map((m) => ({
        role: m.role as "user" | "assistant",
        content: String(m.content),
      }));

      // 5. 执行 agent
      const result = await agentExecutor.execute(routerConfig, formattedMessages);

      // 6. 提取 assistant 回复
      const assistantText =
        result.response ?? result.messages?.at(-1)?.content ?? "";
      const replyContent =
        typeof assistantText === "string"
          ? assistantText
          : JSON.stringify(assistantText);

      // 7. 保存回复
      await chatService.addMessage(conversationId, "assistant", replyContent);

      // 8. 通过 lark-cli 回复飞书
      await this.replyToLark(msg, replyContent);
    } catch (err) {
      console.error(
        "[LarkBridge] 处理消息失败:",
        err instanceof Error ? err.message : err,
      );
    }
  }

  private async getOrCreateConversation(
    chatService: ChatService,
    chatId: string,
  ): Promise<string> {
    const existing = this.chatConversations.get(chatId);
    if (existing) return existing;

    const conv = await chatService.createConversation(
      `Lark Chat ${chatId}`,
      "lark",
    );
    const conversationId = conv.id;
    this.chatConversations.set(chatId, conversationId);
    return conversationId;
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
