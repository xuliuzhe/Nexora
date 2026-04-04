import { Hono } from "hono";
import { zValidator } from "@hono/zod-validator";
import { CreateChannelSchema, SendMessageSchema, UpdateChannelSchema } from "@nexora/shared";
import type { ChannelStore } from "../storage/channel.js";
import type { ChannelService } from "../services/channelService.js";

export interface ChannelRouteDeps {
  channelStore: ChannelStore;
  channelService: ChannelService;
}

export function createChannelRoutes(deps: ChannelRouteDeps) {
  return new Hono()

    // List channels
    .get("/", async (c) => {
      const channels = await deps.channelStore.list();
      return c.json(channels);
    })

    // Create channel
    .post("/", zValidator("json", CreateChannelSchema), async (c) => {
      const body = c.req.valid("json");
      const channel = await deps.channelStore.create({
        name: body.name,
        type: body.type,
        description: body.description,
        members: body.members,
      });
      return c.json(channel, 201);
    })

    // Get channel details
    .get("/:id", async (c) => {
      const id = c.req.param("id");
      const channel = await deps.channelStore.get(id);
      if (!channel) return c.json({ error: "Channel not found" }, 404);
      return c.json(channel);
    })

    // Get main timeline messages
    .get("/:id/messages", async (c) => {
      const id = c.req.param("id");
      const messages = await deps.channelStore.getMainMessages(id);
      return c.json(messages);
    })

    // Send a message
    .post("/:id/messages", zValidator("json", SendMessageSchema), async (c) => {
      const id = c.req.param("id");
      const body = c.req.valid("json");
      try {
        const message = await deps.channelService.sendMessage(id, body.content, {
          parentId: body.parentId,
          asTask: body.asTask,
        });
        return c.json(message, 201);
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        return c.json({ error: msg }, 400);
      }
    })

    // Get thread replies
    .get("/:id/threads/:msgId", async (c) => {
      const id = c.req.param("id");
      const msgId = c.req.param("msgId");
      const messages = await deps.channelStore.getThreadMessages(id, msgId);
      return c.json(messages);
    })

    // Reply in thread
    .post(
      "/:id/threads/:msgId",
      zValidator("json", SendMessageSchema),
      async (c) => {
        const id = c.req.param("id");
        const msgId = c.req.param("msgId");
        const body = c.req.valid("json");
        try {
          const message = await deps.channelService.sendMessage(id, body.content, {
            parentId: msgId,
          });
          return c.json(message, 201);
        } catch (err) {
          const msg = err instanceof Error ? err.message : String(err);
          return c.json({ error: msg }, 400);
        }
      },
    )

    // Update channel
    .patch("/:id", zValidator("json", UpdateChannelSchema), async (c) => {
      const id = c.req.param("id");
      const body = c.req.valid("json");
      const updated = await deps.channelStore.update(id, body);
      if (!updated) return c.json({ error: "Channel not found" }, 404);
      return c.json(updated);
    })

    // Delete channel
    .delete("/:id", async (c) => {
      const id = c.req.param("id");
      const deleted = await deps.channelStore.delete(id);
      if (!deleted) return c.json({ error: "Channel not found" }, 404);
      return c.json({ ok: true });
    });
}
