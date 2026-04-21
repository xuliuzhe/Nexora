import { Hono } from "hono";
import { SystemSettingsStore } from "../storage/systemSettings.js";
import { UpdateSystemSettingsSchema } from "@nexora/shared";
import { zValidator } from "@hono/zod-validator";

/**
 * Settings route — system settings CRUD + restart.
 */
export function createSettingsRoutes() {
  const store = new SystemSettingsStore();

  return new Hono()
    .get("/", async (c) => {
      const settings = await store.load();
      return c.json(settings);
    })
    .put("/", zValidator("json", UpdateSystemSettingsSchema), async (c) => {
      const partial = c.req.valid("json");
      const updated = await store.update(partial);
      return c.json(updated);
    })
    .post("/restart", async (c) => {
      console.log("[settings] Restart requested, exiting in 1s...");

      // Return response first
      const response = c.json({ message: "Server restarting..." });

      // Exit after a short delay to allow response to be sent
      setTimeout(() => {
        console.log("[settings] Exiting process for restart");
        process.exit(0);
      }, 1000);

      return response;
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
