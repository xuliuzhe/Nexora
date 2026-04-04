import { Hono } from "hono";
import type { ChannelStore } from "../storage/channel.js";

export interface ThreadRouteDeps {
  channelStore: ChannelStore;
}

export function createThreadRoutes(deps: ThreadRouteDeps) {
  return new Hono().get("/", async (c) => {
    const limit = Math.min(Number(c.req.query("limit") ?? "20"), 100);
    const offset = Number(c.req.query("offset") ?? "0");

    const channels = await deps.channelStore.list();

    const allSummaries = (
      await Promise.all(
        channels.map((ch) => deps.channelStore.getThreadSummaries(ch.id)),
      )
    ).flat();

    allSummaries.sort(
      (a, b) => new Date(b.lastReplyAt).getTime() - new Date(a.lastReplyAt).getTime(),
    );

    const page = allSummaries.slice(offset, offset + limit);
    return c.json(page);
  });
}
