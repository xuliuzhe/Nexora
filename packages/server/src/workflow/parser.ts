import { readdir } from "node:fs/promises";
import { join } from "node:path";
import { parse as parseYaml } from "yaml";
import { WorkflowDefSchema } from "@nexora/shared";
import type { WorkflowDef } from "@nexora/shared";

/**
 * Load a single workflow definition from a YAML file.
 * Parses the YAML and validates it against WorkflowDefSchema.
 */
export async function loadWorkflow(filePath: string): Promise<WorkflowDef> {
  const file = Bun.file(filePath);
  if (!(await file.exists())) {
    throw new Error(`Workflow file not found: ${filePath}`);
  }

  const text = await file.text();
  const raw = parseYaml(text);

  // YAML uses snake_case (on_step_error, on_complete) but schema uses camelCase
  const normalized = normalizeKeys(raw);

  const result = WorkflowDefSchema.safeParse(normalized);
  if (!result.success) {
    const errors = result.error.issues
      .map((i) => `${i.path.join(".")}: ${i.message}`)
      .join("; ");
    throw new Error(`Invalid workflow definition in ${filePath}: ${errors}`);
  }

  return result.data;
}

/**
 * Load all workflow YAML files from a directory (non-recursive).
 * Files must have .yaml or .yml extension.
 */
export async function loadWorkflowsFromDir(
  dir: string,
): Promise<WorkflowDef[]> {
  const entries = await readdir(dir, { withFileTypes: true });
  const yamlFiles = entries
    .filter(
      (e) =>
        e.isFile() && (e.name.endsWith(".yaml") || e.name.endsWith(".yml")),
    )
    .map((e) => join(dir, e.name));

  const workflows: WorkflowDef[] = [];
  for (const filePath of yamlFiles) {
    workflows.push(await loadWorkflow(filePath));
  }
  return workflows;
}

/**
 * Convert snake_case keys to camelCase (shallow + steps array).
 */
function normalizeKeys(obj: Record<string, unknown>): Record<string, unknown> {
  const result: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(obj)) {
    const camelKey = key.replace(/_([a-z])/g, (_, c) => c.toUpperCase());
    if (camelKey === "steps" && Array.isArray(value)) {
      result[camelKey] = value.map((step: Record<string, unknown>) =>
        normalizeKeys(step),
      );
    } else {
      result[camelKey] = value;
    }
  }
  return result;
}
