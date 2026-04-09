import { Hono } from "hono";
import { zValidator } from "@hono/zod-validator";
import { z } from "zod";
import { mkdir, readFile, writeFile, readdir, stat, unlink } from "node:fs/promises";
import { join } from "node:path";
import { stringify as toYaml } from "yaml";
import { CreateAgentSchema, UpdateAgentSchema, AgentConfigSchema } from "@nexora/shared";
import { listAgents, loadAgent } from "../agent/loader.js";
import type { ChannelStore } from "../storage/channel.js";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface AgentRouteDeps {
  agentsDir: string;
  channelStore: ChannelStore;
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function validateFilename(filename: string): boolean {
  if (filename.includes("..") || filename.includes("/") || filename.includes("\\")) {
    return false;
  }
  return filename.length > 0;
}

// ---------------------------------------------------------------------------
// Route factory
// ---------------------------------------------------------------------------

export function createAgentRoutes(deps: AgentRouteDeps) {
  const app = new Hono();

  // -------------------------------------------------------------------------
  // GET / — list all agents
  // -------------------------------------------------------------------------
  app.get("/", async (c) => {
    const dirNames = await listAgents(deps.agentsDir);
    const agents = await Promise.all(
      dirNames.map(async (dirName) => {
        try {
          return await loadAgent(deps.agentsDir, dirName);
        } catch {
          return null;
        }
      }),
    );
    return c.json(agents.filter(Boolean));
  });

  // -------------------------------------------------------------------------
  // POST / — create new agent (directory-based)
  // -------------------------------------------------------------------------
  app.post("/", zValidator("json", CreateAgentSchema), async (c) => {
    const body = c.req.valid("json");
    const agentDir = join(deps.agentsDir, body.name);

    const existing = await listAgents(deps.agentsDir);
    if (existing.includes(body.name)) {
      return c.json({ error: `Agent '${body.name}' already exists` }, 409);
    }

    await mkdir(join(agentDir, "memory"), { recursive: true });

    // 分离 systemPrompt 和其他配置字段
    const { systemPrompt, ...configFields } = body;
    const config = AgentConfigSchema.parse(configFields);
    await writeFile(join(agentDir, "agent.yaml"), toYaml(config), "utf-8");
    await writeFile(join(agentDir, "AGENT.md"), systemPrompt || "", "utf-8");
    await writeFile(join(agentDir, "memory", "MEMORY.md"), "", "utf-8");

    return c.json(config, 201);
  });

  // -------------------------------------------------------------------------
  // GET /:name — agent detail
  // -------------------------------------------------------------------------
  app.get("/:name", async (c) => {
    const name = c.req.param("name");
    try {
      const loaded = await loadAgent(deps.agentsDir, name);
      return c.json(loaded);
    } catch {
      return c.json({ error: `Agent '${name}' not found` }, 404);
    }
  });

  // -------------------------------------------------------------------------
  // PUT /:name — update agent.yaml
  // -------------------------------------------------------------------------
  app.put("/:name", zValidator("json", UpdateAgentSchema), async (c) => {
    const name = c.req.param("name");
    const patch = c.req.valid("json");

    let loaded;
    try {
      loaded = await loadAgent(deps.agentsDir, name);
    } catch {
      return c.json({ error: `Agent '${name}' not found` }, 404);
    }

    const merged = AgentConfigSchema.parse({
      ...loaded.config,
      ...Object.fromEntries(Object.entries(patch).filter(([, v]) => v !== undefined)),
    });

    await writeFile(join(deps.agentsDir, name, "agent.yaml"), toYaml(merged), "utf-8");
    return c.json(merged);
  });

  // -------------------------------------------------------------------------
  // GET /:name/instructions — read AGENT.md
  // -------------------------------------------------------------------------
  app.get("/:name/instructions", async (c) => {
    const name = c.req.param("name");
    try {
      const content = await readFile(join(deps.agentsDir, name, "AGENT.md"), "utf-8");
      return c.json({ content });
    } catch {
      return c.json({ content: "" });
    }
  });

  // -------------------------------------------------------------------------
  // PUT /:name/instructions — write AGENT.md
  // -------------------------------------------------------------------------
  app.put(
    "/:name/instructions",
    zValidator("json", z.object({ content: z.string() })),
    async (c) => {
      const name = c.req.param("name");
      const { content } = c.req.valid("json");

      const existing = await listAgents(deps.agentsDir);
      if (!existing.includes(name)) {
        return c.json({ error: `Agent '${name}' not found` }, 404);
      }

      const agentDir = join(deps.agentsDir, name);
      await writeFile(join(agentDir, "AGENT.md"), content, "utf-8");
      return c.json({ saved: true });
    },
  );

  // -------------------------------------------------------------------------
  // GET /:name/memory — list files in memory/ dir
  // -------------------------------------------------------------------------
  app.get("/:name/memory", async (c) => {
    const name = c.req.param("name");
    const memDir = join(deps.agentsDir, name, "memory");
    try {
      const entries = await readdir(memDir, { withFileTypes: true });
      const files = await Promise.all(
        entries
          .filter((e) => e.isFile())
          .map(async (e) => {
            const filePath = join(memDir, e.name);
            const info = await stat(filePath);
            return { name: e.name, size: info.size, updatedAt: info.mtime.toISOString() };
          }),
      );
      return c.json({ files });
    } catch {
      return c.json({ files: [] });
    }
  });

  // -------------------------------------------------------------------------
  // GET /:name/memory/:file — read specific memory file
  // -------------------------------------------------------------------------
  app.get("/:name/memory/:file", async (c) => {
    const name = c.req.param("name");
    const file = c.req.param("file");

    if (!validateFilename(file)) {
      return c.json({ error: "Invalid filename" }, 400);
    }

    try {
      const content = await readFile(join(deps.agentsDir, name, "memory", file), "utf-8");
      return c.json({ file, content });
    } catch {
      return c.json({ error: "File not found" }, 404);
    }
  });

  // -------------------------------------------------------------------------
  // PUT /:name/memory/:file — write specific memory file
  // -------------------------------------------------------------------------
  app.put(
    "/:name/memory/:file",
    zValidator("json", z.object({ content: z.string() })),
    async (c) => {
      const name = c.req.param("name");
      const file = c.req.param("file");
      const { content } = c.req.valid("json");

      if (!validateFilename(file)) {
        return c.json({ error: "Invalid filename" }, 400);
      }

      const existing = await listAgents(deps.agentsDir);
      if (!existing.includes(name)) {
        return c.json({ error: `Agent '${name}' not found` }, 404);
      }

      const memDir = join(deps.agentsDir, name, "memory");
      await mkdir(memDir, { recursive: true });
      await writeFile(join(memDir, file), content, "utf-8");
      return c.json({ saved: true });
    },
  );

  // -------------------------------------------------------------------------
  // DELETE /:name/memory/:file — delete a memory file
  // -------------------------------------------------------------------------
  app.delete("/:name/memory/:file", async (c) => {
    const name = c.req.param("name");
    const file = c.req.param("file");

    if (!validateFilename(file)) {
      return c.json({ error: "Invalid filename" }, 400);
    }

    try {
      await unlink(join(deps.agentsDir, name, "memory", file));
      return c.json({ ok: true });
    } catch {
      return c.json({ error: "File not found" }, 404);
    }
  });

  // -------------------------------------------------------------------------
  // DELETE /:name — delete agent (directory + DM channel)
  // -------------------------------------------------------------------------
  app.delete("/:name", async (c) => {
    const name = c.req.param("name")

    try {
      await loadAgent(deps.agentsDir, name)
    } catch {
      return c.json({ error: `Agent '${name}' not found` }, 404)
    }

    // 删除 agent 目录(保留数据,只删除配置)
    const agentDir = join(deps.agentsDir, name)
    try {
      // 只删除 agent.yaml,保留 memory 和 AGENT.md 作为归档
      await unlink(join(agentDir, "agent.yaml"))

      // 将关联的 DM channel 标记为 archived
      const channels = await deps.channelStore.list()
      const dm = channels.find((ch) => ch.type === "dm" && ch.dmAgent === name)
      if (dm) {
        await deps.channelStore.update(dm.id, { archived: true })
      }

      // 从所有频道的 members 列表中移除该 agent
      for (const channel of channels) {
        if (channel.members.includes(name)) {
          const updatedMembers = channel.members.filter((m) => m !== name)
          await deps.channelStore.update(channel.id, { members: updatedMembers })
        }
      }

      return c.json({ ok: true })
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err)
      return c.json({ error: msg }, 500)
    }
  })

  // -------------------------------------------------------------------------
  // POST /:name/ensure-dm — ensure a DM channel exists for this agent
  // -------------------------------------------------------------------------
  app.post("/:name/ensure-dm", async (c) => {
    const name = c.req.param("name");

    const existing = await listAgents(deps.agentsDir);
    if (!existing.includes(name)) {
      return c.json({ error: `Agent '${name}' not found` }, 404);
    }

    const channels = await deps.channelStore.list();
    const dm = channels.find((ch) => ch.type === "dm" && ch.dmAgent === name);

    if (dm) {
      return c.json({ channelId: dm.id });
    }

    const created = await deps.channelStore.create({
      name: `DM:${name}`,
      type: "dm",
      members: ["user", name],
      dmAgent: name,
    });
    return c.json({ channelId: created.id }, 201);
  });

  return app;
}
