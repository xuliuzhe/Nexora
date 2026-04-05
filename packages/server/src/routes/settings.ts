import { Hono } from "hono";

/**
 * Settings route — returns system status overview.
 * Simplified for v3: no LLM client or tool registry deps.
 */
export function createSettingsRoutes() {
  return new Hono()
    .get("/", (c) => {
      return c.json({
        version: "3.0.0",
        mode: "sdk",
      });
    });
}

/**
 * Tools route — stub for v3 (tools are provided by Claude SDK).
 */
export function createToolsRoutes() {
  return new Hono()
    .get("/", (c) => c.json([]));
}

// Default echo-mode exports
export const settingsRoutes = createSettingsRoutes();
export const toolsRoutes = createToolsRoutes();
export const agentsRoutes = new Hono().get("/", (c) => c.json([]));
