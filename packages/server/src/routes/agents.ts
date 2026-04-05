import { Hono } from "hono";
import { zValidator } from "@hono/zod-validator";
import { z } from "zod";
import { readdir, readFile, stat, writeFile, unlink, mkdir } from "node:fs/promises";
import { join, basename, relative } from "node:path";
import { stringify as toYaml } from "yaml";
import { AgentConfigSchema, CreateAgentSchema, UpdateAgentSchema } from "@nexora/shared";
import type { AgentRegistry } from "../agent/registry.js";
import type { AgentStatusManager } from "../services/agentStatus.js";
import type { ChannelStore } from "../storage/channel.js";
import type { LLMClient } from "../engine/api/types.js";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface AgentRouteDeps {
  agentRegistry: AgentRegistry;
  agentStatus: AgentStatusManager;
  agentsDir: string;
  memoryDir: string;
  channelStore: ChannelStore;
  cheapClient?: LLMClient;
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function getMemoryScopeDir(memoryDir: string, scope: string, agentName: string): string {
  if (scope === "own") return join(memoryDir, "agent", agentName);
  if (scope === "project") return join(memoryDir, "project");
  return join(memoryDir, "global");
}

function validateMemoryFilename(filename: string): boolean {
  if (filename !== basename(filename)) return false;
  if (!filename.endsWith(".md")) return false;
  if (filename.includes("..")) return false;
  return filename.length > 0;
}

async function listFilesRecursive(dir: string, root: string): Promise<string[]> {
  const results: string[] = [];
  try {
    const entries = await readdir(dir, { withFileTypes: true });
    for (const entry of entries) {
      const full = join(dir, entry.name);
      if (entry.isDirectory()) {
        results.push(...(await listFilesRecursive(full, root)));
      } else {
        results.push(relative(root, full).replace(/\\/g, "/"));
      }
    }
  } catch {
    // Directory may not exist
  }
  return results;
}

// ---------------------------------------------------------------------------
// Route factory
// ---------------------------------------------------------------------------

export function createAgentRoutes(deps: AgentRouteDeps) {
  const app = new Hono();

  // -------------------------------------------------------------------------
  // GET / — list all agents with status
  // -------------------------------------------------------------------------
  app.get("/", (c) => {
    const agents = deps.agentRegistry.list().map((a) => ({
      name: a.name,
      description: a.description,
      model: a.model,
      tools: a.tools,
      status: deps.agentStatus.getStatus(a.name),
    }));
    return c.json(agents);
  });

  // -------------------------------------------------------------------------
  // POST /generate-prompt — AI generate systemPrompt from name + description
  // -------------------------------------------------------------------------
  app.post(
    "/generate-prompt",
    zValidator(
      "json",
      z.object({ name: z.string(), description: z.string().optional() }),
    ),
    async (c) => {
      if (!deps.cheapClient) {
        return c.json({ error: "LLM not available" }, 503);
      }

      const { name, description } = c.req.valid("json");
      const desc = description?.trim() ? `，描述为"${description.trim()}"` : "";

      const result = await deps.cheapClient.chat({
        messages: [
          {
            role: "user",
            content: `请为一个名为"${name}"${desc}的 AI Agent 生成专业的 system prompt。

要求：
1. 用中文编写
2. 明确角色定位和专业领域
3. 列出核心职责（3-5条）
4. 包含回复规范（简洁、专业、中文）
5. 直接输出 prompt 内容，不要包裹在代码块中，不要加标题或解释`,
          },
        ],
        maxTokens: 1024,
        temperature: 0.7,
      });

      return c.json({ systemPrompt: result.content.trim() });
    },
  );

  // -------------------------------------------------------------------------
  // POST / — create new agent
  // -------------------------------------------------------------------------
  app.post("/", zValidator("json", CreateAgentSchema), async (c) => {
    const body = c.req.valid("json");

    if (deps.agentRegistry.has(body.name)) {
      return c.json({ error: `Agent '${body.name}' already exists` }, 409);
    }

    // Auto-generate systemPrompt if not provided
    let { systemPrompt } = body;
    if (!systemPrompt && deps.cheapClient) {
      const desc = body.description?.trim()
        ? `，描述为"${body.description.trim()}"`
        : "";
      try {
        const res = await deps.cheapClient.chat({
          messages: [
            {
              role: "user",
              content: `请为一个名为"${body.name}"${desc}的 AI Agent 生成专业的 system prompt。要求：用中文编写，明确角色定位，列出3-5条核心职责，包含回复规范。直接输出 prompt 内容，不要代码块或解释。`,
            },
          ],
          maxTokens: 1024,
        });
        systemPrompt = res.content.trim();
      } catch {
        // Fallback: proceed without systemPrompt
      }
    }

    const yamlContent = toYaml({
      name: body.name,
      description: body.description,
      model: body.model,
      autoUpgrade: body.autoUpgrade,
      tools: body.tools,
      memoryScope: body.memoryScope,
      systemPrompt,
      maxToolRounds: body.maxToolRounds,
      maxDepth: body.maxDepth,
    });

    await writeFile(join(deps.agentsDir, `${body.name}.yaml`), yamlContent, "utf-8");

    const parsed = AgentConfigSchema.parse({ ...body, systemPrompt });
    deps.agentRegistry.register(parsed);
    deps.agentStatus.setStatus(body.name, "online");

    // Create DM channel for the new agent
    const dmName = `DM:${body.name}`;
    const existing = await deps.channelStore.list();
    const hasDm = existing.some((ch) => ch.name === dmName);
    if (!hasDm) {
      await deps.channelStore.create({
        name: dmName,
        type: "dm",
        members: ["user", body.name],
      });
    }

    return c.json(parsed, 201);
  });

  // -------------------------------------------------------------------------
  // GET /:name — agent detail (full config + status)
  // -------------------------------------------------------------------------
  app.get("/:name", (c) => {
    const name = c.req.param("name");
    // Guard: don't match sub-paths that have more segments
    if (name.includes("/")) {
      return c.json({ error: "Not found" }, 404);
    }
    const agent = deps.agentRegistry.get(name);
    if (!agent) {
      return c.json({ error: `Agent '${name}' not found` }, 404);
    }
    return c.json({ ...agent, status: deps.agentStatus.getStatus(name) });
  });

  // -------------------------------------------------------------------------
  // PUT /:name — update agent
  // -------------------------------------------------------------------------
  app.put("/:name", zValidator("json", UpdateAgentSchema), async (c) => {
    const name = c.req.param("name");
    const patch = c.req.valid("json");

    const existing = deps.agentRegistry.get(name);
    if (!existing) {
      return c.json({ error: `Agent '${name}' not found` }, 404);
    }

    const merged = {
      ...existing,
      ...Object.fromEntries(
        Object.entries(patch).filter(([, v]) => v !== undefined),
      ),
    };

    const validated = AgentConfigSchema.parse(merged);

    const yamlContent = toYaml({
      name: validated.name,
      description: validated.description,
      model: validated.model,
      autoUpgrade: validated.autoUpgrade,
      tools: validated.tools,
      memoryScope: validated.memoryScope,
      systemPrompt: validated.systemPrompt,
      maxToolRounds: validated.maxToolRounds,
      maxDepth: validated.maxDepth,
    });

    await writeFile(join(deps.agentsDir, `${name}.yaml`), yamlContent, "utf-8");
    deps.agentRegistry.register(validated);

    return c.json(validated);
  });

  // -------------------------------------------------------------------------
  // DELETE /:name — delete agent
  // -------------------------------------------------------------------------
  app.delete("/:name", async (c) => {
    const name = c.req.param("name");

    if (!deps.agentRegistry.has(name)) {
      return c.json({ error: `Agent '${name}' not found` }, 404);
    }

    deps.agentRegistry.remove(name);
    deps.agentStatus.setStatus(name, "offline");

    const yamlPath = join(deps.agentsDir, `${name}.yaml`);
    try {
      await unlink(yamlPath);
    } catch {
      // YAML may not exist on disk (registered programmatically)
    }

    return c.json({ deleted: true, name });
  });

  // -------------------------------------------------------------------------
  // GET /:name/memory — list memory files for agent scope
  // -------------------------------------------------------------------------
  app.get("/:name/memory", async (c) => {
    const name = c.req.param("name");
    const agent = deps.agentRegistry.get(name);
    if (!agent) {
      return c.json({ error: `Agent '${name}' not found` }, 404);
    }

    const scopeDir = getMemoryScopeDir(deps.memoryDir, agent.memoryScope, name);
    const files = await listFilesRecursive(scopeDir, scopeDir);
    return c.json(files);
  });

  // -------------------------------------------------------------------------
  // GET /:name/memory/:filename — read a memory file
  // -------------------------------------------------------------------------
  app.get("/:name/memory/:filename", async (c) => {
    const name = c.req.param("name");
    const filename = c.req.param("filename");

    if (!validateMemoryFilename(filename)) {
      return c.json({ error: "Invalid filename" }, 400);
    }

    const agent = deps.agentRegistry.get(name);
    if (!agent) {
      return c.json({ error: `Agent '${name}' not found` }, 404);
    }

    const scopeDir = getMemoryScopeDir(deps.memoryDir, agent.memoryScope, name);
    const fullPath = join(scopeDir, filename);

    try {
      const content = await readFile(fullPath, "utf-8");
      return c.json({ filename, content });
    } catch (err: any) {
      if (err.code === "ENOENT") {
        return c.json({ error: "File not found" }, 404);
      }
      return c.json({ error: "Failed to read file" }, 500);
    }
  });

  // -------------------------------------------------------------------------
  // PUT /:name/memory/:filename — write/update a memory file
  // -------------------------------------------------------------------------
  app.put(
    "/:name/memory/:filename",
    zValidator("json", z.object({ content: z.string() })),
    async (c) => {
      const name = c.req.param("name");
      const filename = c.req.param("filename");
      const { content } = c.req.valid("json");

      if (!validateMemoryFilename(filename)) {
        return c.json({ error: "Invalid filename" }, 400);
      }

      const agent = deps.agentRegistry.get(name);
      if (!agent) {
        return c.json({ error: `Agent '${name}' not found` }, 404);
      }

      const scopeDir = getMemoryScopeDir(deps.memoryDir, agent.memoryScope, name);
      await mkdir(scopeDir, { recursive: true });
      const fullPath = join(scopeDir, filename);
      await writeFile(fullPath, content, "utf-8");

      return c.json({ filename, saved: true });
    },
  );

  // -------------------------------------------------------------------------
  // DELETE /:name/memory/:filename — delete a memory file
  // -------------------------------------------------------------------------
  app.delete("/:name/memory/:filename", async (c) => {
    const name = c.req.param("name");
    const filename = c.req.param("filename");

    if (!validateMemoryFilename(filename)) {
      return c.json({ error: "Invalid filename" }, 400);
    }

    const agent = deps.agentRegistry.get(name);
    if (!agent) {
      return c.json({ error: `Agent '${name}' not found` }, 404);
    }

    const scopeDir = getMemoryScopeDir(deps.memoryDir, agent.memoryScope, name);
    const fullPath = join(scopeDir, filename);

    try {
      await unlink(fullPath);
      return c.json({ deleted: true, filename });
    } catch (err: any) {
      if (err.code === "ENOENT") {
        return c.json({ error: "File not found" }, 404);
      }
      return c.json({ error: "Failed to delete file" }, 500);
    }
  });

  // -------------------------------------------------------------------------
  // GET /:name/workspace — list workspace files
  // -------------------------------------------------------------------------
  app.get("/:name/workspace", async (c) => {
    const name = c.req.param("name");
    const agentDir = join(deps.memoryDir, "workflow", name);
    const files = await listFilesRecursive(agentDir, agentDir);
    return c.json(files);
  });

  // -------------------------------------------------------------------------
  // GET /:name/workspace/* — read a workspace file
  // -------------------------------------------------------------------------
  app.get("/:name/workspace/*", async (c) => {
    const name = c.req.param("name");
    const filePath = c.req.path.split("/workspace/").slice(1).join("/workspace/");
    const fullPath = join(deps.memoryDir, "workflow", name, filePath);

    try {
      const file = Bun.file(fullPath);
      if (!(await file.exists())) {
        return c.json({ error: "File not found" }, 404);
      }
      const content = await file.text();
      return c.json({ path: filePath, content });
    } catch {
      return c.json({ error: "Failed to read file" }, 500);
    }
  });

  return app;
}
