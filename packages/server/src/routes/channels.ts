import { Hono } from "hono";
import { zValidator } from "@hono/zod-validator";
import { z } from "zod";
import { CreateChannelSchema, ChannelFeishuConfigSchema, SendMessageSchema } from "@nexora/shared";
import type { ChannelStore } from "../storage/channel.js";
import type { ChannelService } from "../services/channelService.js";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface ChannelRouteDeps {
  channelStore: ChannelStore;
  channelService: ChannelService;
}

const UpdateChannelSchema = z.object({
  name: z.string().min(1).optional(),
  description: z.string().optional(),
  members: z.array(z.string()).optional(),
  archived: z.boolean().optional(),
  projectDir: z.string().optional(), // 绑定的项目目录
  feishu: ChannelFeishuConfigSchema.optional(), // 飞书机器人绑定
});

const AddMemberSchema = z.object({ agentName: z.string().min(1) });

// ---------------------------------------------------------------------------
// Route factory
// ---------------------------------------------------------------------------

export function createChannelRoutes(deps: ChannelRouteDeps) {
  const app = new Hono();

  // GET / — list channels
  app.get("/", async (c) => {
    const channels = await deps.channelStore.list();
    return c.json(channels);
  });

  // POST / — create channel
  app.post("/", zValidator("json", CreateChannelSchema), async (c) => {
    const body = c.req.valid("json");
    const channel = await deps.channelStore.create({
      name: body.name,
      type: body.type,
      members: body.members,
      dmAgent: body.dmAgent,
      projectDir: body.projectDir,
      feishu: body.feishu,
    });
    return c.json(channel, 201);
  });

  // GET /:id — channel detail
  app.get("/:id", async (c) => {
    const id = c.req.param("id");
    const channel = await deps.channelStore.get(id);
    if (!channel) return c.json({ error: "Channel not found" }, 404);
    return c.json(channel);
  });

  // PATCH /:id — update name / archived
  app.patch("/:id", zValidator("json", UpdateChannelSchema), async (c) => {
    const id = c.req.param("id");
    const body = c.req.valid("json");
    try {
      const updated = await deps.channelStore.update(id, body);
      return c.json(updated);
    } catch {
      return c.json({ error: "Channel not found" }, 404);
    }
  });

  // DELETE /:id — archive channel
  app.delete("/:id", async (c) => {
    const id = c.req.param("id");
    try {
      await deps.channelStore.update(id, { archived: true });
      return c.json({ ok: true });
    } catch {
      return c.json({ error: "Channel not found" }, 404);
    }
  });

  // POST /:id/members — add member
  app.post("/:id/members", zValidator("json", AddMemberSchema), async (c) => {
    const id = c.req.param("id");
    const { agentName } = c.req.valid("json");
    try {
      await deps.channelStore.addMember(id, agentName);
      return c.json({ ok: true });
    } catch {
      return c.json({ error: "Channel not found" }, 404);
    }
  });

  // DELETE /:id/members/:name — remove member
  app.delete("/:id/members/:name", async (c) => {
    const id = c.req.param("id");
    const name = c.req.param("name");
    try {
      await deps.channelStore.removeMember(id, name);
      return c.json({ ok: true });
    } catch {
      return c.json({ error: "Channel not found" }, 404);
    }
  });

  // GET /:id/messages — main timeline messages
  app.get("/:id/messages", async (c) => {
    const id = c.req.param("id");
    const before = c.req.query("before");
    const limitStr = c.req.query("limit");
    const limit = limitStr ? Number(limitStr) : undefined;
    const messages = await deps.channelStore.getMainMessages(id, { before, limit });
    return c.json(messages);
  });

  // POST /:id/messages — send message
  app.post("/:id/messages", zValidator("json", SendMessageSchema), async (c) => {
    const id = c.req.param("id");
    const body = c.req.valid("json");
    try {
      const message = await deps.channelService.handleMessage(id, body.content, body.threadId, body.asTask);
      return c.json(message, 201);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      return c.json({ error: msg }, 400);
    }
  });

  // GET /:id/threads/:threadId — thread messages
  app.get("/:id/threads/:threadId", async (c) => {
    const id = c.req.param("id");
    const threadId = c.req.param("threadId");
    const messages = await deps.channelStore.getThreadMessages(id, threadId);
    return c.json(messages);
  });

  // POST /:id/threads/:threadId — reply in thread
  app.post("/:id/threads/:threadId", zValidator("json", SendMessageSchema), async (c) => {
    const id = c.req.param("id");
    const threadId = c.req.param("threadId");
    const body = c.req.valid("json");
    try {
      const message = await deps.channelService.handleThreadReply(id, threadId, body.content);
      return c.json(message, 201);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      return c.json({ error: msg }, 400);
    }
  });

  return app;
}
