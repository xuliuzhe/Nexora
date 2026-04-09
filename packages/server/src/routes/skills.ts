import { Hono } from "hono"
import { listSkills, viewSkill, viewSkillReference } from "../skills/loader.js"

// ---------------------------------------------------------------------------
// Route factory
// ---------------------------------------------------------------------------

export function createSkillRoutes() {
  const app = new Hono()

  // GET / — list all skills
  app.get("/", async (c) => {
    try {
      const skills = await listSkills()
      return c.json({ skills })
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err)
      return c.json({ error: msg }, 500)
    }
  })

  // GET /:name — get skill detail by name
  app.get("/:name", async (c) => {
    const name = c.req.param("name")

    try {
      const skill = await viewSkill(name)
      if (!skill) {
        return c.json({ error: "Skill not found" }, 404)
      }
      return c.json(skill)
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err)
      return c.json({ error: msg }, 500)
    }
  })

  // GET /:name/references/:file — get skill reference file
  app.get("/:name/references/:file", async (c) => {
    const name = c.req.param("name")
    const file = c.req.param("file")

    try {
      const content = await viewSkillReference(name, `references/${file}`)
      if (!content) {
        return c.json({ error: "Reference not found" }, 404)
      }
      return c.json({ file, content })
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err)
      return c.json({ error: msg }, 500)
    }
  })

  return app
}
