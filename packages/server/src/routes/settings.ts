import { Hono } from "hono";
import type { ToolRegistry } from "../engine/tools/registry.js";
import type { AgentRegistry } from "../agent/registry.js";
import type { AgentStatusManager } from "../services/agentStatus.js";

export interface SettingsRouteDeps {
  toolRegistry: ToolRegistry;
  agentRegistry: AgentRegistry;
  agentStatus?: AgentStatusManager;
  llmInfo?: {
    cheap?: { provider: string; model: string; baseUrl?: string };
    expensive?: { provider: string; model: string; baseUrl?: string };
  };
}

/**
 * Create settings/tools/agents routes.
 * Without deps, returns stub data (echo mode).
 */
export function createSettingsRoutes(deps?: SettingsRouteDeps) {
  return new Hono()

    // GET /api/settings — system status overview
    .get("/", (c) => {
      return c.json({
        version: "0.2.0",
        mode: deps ? "llm" : "echo",
        cheap: deps?.llmInfo?.cheap ?? null,
        expensive: deps?.llmInfo?.expensive ?? null,
      });
    });
}

/**
 * Create tools listing route.
 */
export function createToolsRoutes(deps?: SettingsRouteDeps) {
  return new Hono()

    // GET /api/tools — list registered tools
    .get("/", (c) => {
      if (!deps) {
        return c.json([]);
      }
      const tools = deps.toolRegistry.getAll().map((t) => ({
        name: t.name,
        description: t.description,
        isReadOnly: t.isReadOnly,
        dangerLevel: t.dangerLevel,
      }));
      return c.json(tools);
    });
}

/**
 * Create agents listing route.
 */
export function createAgentsRoutes(deps?: SettingsRouteDeps) {
  return new Hono()

    // GET /api/agents — list loaded agents
    .get("/", (c) => {
      if (!deps) {
        return c.json([]);
      }
      const agents = deps.agentRegistry.list().map((a) => ({
        name: a.name,
        description: a.description,
        model: a.model,
        tools: a.tools,
        status: deps.agentStatus?.getStatus(a.name) ?? "online",
      }));
      return c.json(agents);
    });
}

/**
 * Default exports for echo mode (no deps).
 */
export const settingsRoutes = createSettingsRoutes();
export const toolsRoutes = createToolsRoutes();
export const agentsRoutes = createAgentsRoutes();
