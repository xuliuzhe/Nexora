import { Hono } from "hono";
import { zValidator } from "@hono/zod-validator";
import { z } from "zod";
import type { Message } from "@nexora/shared";
import { ChatService } from "../services/chatService.js";
import type { AgentExecutor } from "../services/agentExecutor.js";
import type { AgentRegistry } from "../agent/registry.js";

const createConversationSchema = z.object({
  title: z.string().optional(),
  projectId: z.string().optional(),
});

const sendMessageSchema = z.object({
  content: z.string().min(1),
  agent: z.string().optional(),
  project: z.string().optional(),
});

/**
 * 默认使用的 Agent 名称（从 agents/ 目录中的 YAML 定义加载）
 */
const DEFAULT_AGENT = "router";

export interface ChatRouteDeps {
  agentExecutor: AgentExecutor;
  agentRegistry: AgentRegistry;
}

/**
 * 创建 chat 路由。
 * 不传 deps 时使用 echo 模式（向后兼容测试）。
 */
export function createChatRoutes(deps?: ChatRouteDeps) {
  const chatService = new ChatService();

  return new Hono()

    // List conversations
    .get("/conversations", async (c) => {
      const conversations = await chatService.listConversations();
      return c.json(conversations);
    })

    // Create conversation
    .post(
      "/conversations",
      zValidator("json", createConversationSchema),
      async (c) => {
        const { title } = c.req.valid("json");
        const conversation = await chatService.createConversation(
          title ?? "New Conversation",
        );
        return c.json(conversation, 201);
      },
    )

    // Get messages for a conversation
    .get("/conversations/:id/messages", async (c) => {
      const id = c.req.param("id");
      const messages = await chatService.getMessages(id);
      return c.json(messages);
    })

    // Send a message to a conversation
    .post(
      "/conversations/:id/messages",
      zValidator("json", sendMessageSchema),
      async (c) => {
        const id = c.req.param("id");
        const { content, agent: agentName, project } = c.req.valid("json");

        // Save user message
        await chatService.addMessage(id, "user", content);

        // If no deps provided, fall back to echo mode
        if (!deps) {
          const reply = `[Echo] ${content}`;
          await chatService.addMessage(id, "assistant", reply);
          return c.json({ role: "assistant", content: reply });
        }

        // Resolve agent config
        const resolvedName = agentName ?? DEFAULT_AGENT;
        const agentConfig = deps.agentRegistry.get(resolvedName);

        if (!agentConfig) {
          // If the requested agent isn't found, try fallback echo
          const reply = `[Error] Agent "${resolvedName}" not found.`;
          await chatService.addMessage(id, "assistant", reply);
          return c.json({ role: "assistant", content: reply }, 404);
        }

        // Get conversation history as Messages for the LLM
        const history = await chatService.getMessages(id);
        const messages: Message[] = history.map((m) => ({
          role: m.role as Message["role"],
          content: m.content as string,
        }));

        // Execute via AgentExecutor
        try {
          const result = await deps.agentExecutor.execute(
            agentConfig,
            messages,
            { project: project ?? undefined },
          );

          // Save assistant reply
          await chatService.addMessage(id, "assistant", result.content);

          return c.json({
            role: "assistant",
            content: result.content,
            usage: result.usage,
          });
        } catch (err) {
          const errorMsg =
            err instanceof Error ? err.message : String(err);
          const reply = `[Error] LLM 调用失败: ${errorMsg}`;
          await chatService.addMessage(id, "assistant", reply);
          return c.json({ role: "assistant", content: reply }, 500);
        }
      },
    );
}

/**
 * 默认导出 echo 模式的路由（向后兼容现有测试）
 */
export const chatRoutes = createChatRoutes();

export type ChatRoutes = ReturnType<typeof createChatRoutes>;
