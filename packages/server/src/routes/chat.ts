import { Hono } from "hono";
import { zValidator } from "@hono/zod-validator";
import { z } from "zod";
import { ChatService } from "../services/chatService.js";

const chatService = new ChatService();

const createConversationSchema = z.object({
  title: z.string().optional(),
  projectId: z.string().optional(),
});

const sendMessageSchema = z.object({
  content: z.string().min(1),
});

export const chatRoutes = new Hono()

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
      const { title, projectId } = c.req.valid("json");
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
      const { content } = c.req.valid("json");

      // Add user message
      await chatService.addMessage(id, "user", content);

      // Echo reply for now
      const reply = `[Echo] ${content}`;
      await chatService.addMessage(id, "assistant", reply);

      return c.json({ role: "assistant", content: reply });
    },
  );

export type ChatRoutes = typeof chatRoutes;
