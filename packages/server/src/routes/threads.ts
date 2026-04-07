import { Hono } from "hono"
import type { ChannelStore } from "../storage/channel.js"
import type { ThreadSummary } from "@nexora/shared"

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface ThreadRouteDeps {
  channelStore: ChannelStore
}

// ---------------------------------------------------------------------------
// Route factory
// ---------------------------------------------------------------------------

export function createThreadRoutes(deps: ThreadRouteDeps) {
  const app = new Hono()

  // GET / — 活跃线程列表
  app.get("/", async (c) => {
    const limitStr = c.req.query("limit")
    const offsetStr = c.req.query("offset")
    const limit = limitStr ? Number.parseInt(limitStr, 10) : 20
    const offset = offsetStr ? Number.parseInt(offsetStr, 10) : 0

    try {
      // 获取所有频道
      const channels = await deps.channelStore.list()
      const allSummaries: ThreadSummary[] = []

      // 收集所有频道的线程摘要
      for (const channel of channels) {
        if (channel.archived) continue
        const summaries = await deps.channelStore.getThreadSummaries(channel.id)
        allSummaries.push(...summaries)
      }

      // 按最后回复时间降序排序
      allSummaries.sort((a, b) => {
        const timeA = new Date(a.lastReplyAt).getTime()
        const timeB = new Date(b.lastReplyAt).getTime()
        return timeB - timeA
      })

      // 分页
      const paginated = allSummaries.slice(offset, offset + limit)

      return c.json({
        threads: paginated,
        total: allSummaries.length,
        limit,
        offset,
      })
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err)
      return c.json({ error: msg }, 500)
    }
  })

  return app
}
