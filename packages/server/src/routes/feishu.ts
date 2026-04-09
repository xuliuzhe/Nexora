import { Hono } from "hono"
import { zValidator } from "@hono/zod-validator"
import { z } from "zod"
import { listFeishuBots, addFeishuBot, removeFeishuBot } from "../feishu/index.js"

// ---------------------------------------------------------------------------
// Schemas
// ---------------------------------------------------------------------------

const AddBotSchema = z.object({
  appId: z.string().min(1),
  appSecret: z.string().min(1),
  name: z.string().optional(),
})

// ---------------------------------------------------------------------------
// Route factory
// ---------------------------------------------------------------------------

export function createFeishuRoutes() {
  const app = new Hono()

  // GET / — list bots (不返回 appSecret)
  app.get("/", async (c) => {
    const bots = await listFeishuBots()
    // 隐藏 appSecret
    const safeBots = bots.map(({ appId, name }) => ({ appId, name }))
    return c.json(safeBots)
  })

  // POST / — add bot
  app.post("/", zValidator("json", AddBotSchema), async (c) => {
    const { appId, appSecret, name } = c.req.valid("json")
    await addFeishuBot(appId, appSecret, name)
    return c.json({ ok: true, appId }, 201)
  })

  // DELETE /:appId — remove bot
  app.delete("/:appId", async (c) => {
    const appId = c.req.param("appId")
    const removed = await removeFeishuBot(appId)
    if (!removed) {
      return c.json({ error: "Bot not found" }, 404)
    }
    return c.json({ ok: true })
  })

  return app
}
