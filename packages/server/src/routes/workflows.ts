import { Hono } from "hono";
import { resolve } from "node:path";
import { loadWorkflowsFromDir } from "../workflow/parser.js";

/**
 * Workflows route — reads workflow YAML files from workflows/ directory.
 */
export function createWorkflowsRoutes() {
  return new Hono()

    // GET /api/workflows — list loaded workflows
    .get("/", async (c) => {
      const workflowsDir = resolve(process.cwd(), "workflows");

      try {
        const workflows = await loadWorkflowsFromDir(workflowsDir);
        const result = workflows.map((wf) => ({
          id: wf.id,
          name: wf.name,
          project: wf.project ?? null,
          stepsCount: wf.steps.length,
          triggers: wf.triggers,
        }));
        return c.json(result);
      } catch {
        // Directory doesn't exist or is empty
        return c.json([]);
      }
    });
}

export const workflowsRoutes = createWorkflowsRoutes();
