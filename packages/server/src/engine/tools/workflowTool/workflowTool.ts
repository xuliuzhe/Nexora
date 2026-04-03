import { z } from "zod";
import { zodToJsonSchema } from "zod-to-json-schema";
import type { WorkflowDef } from "@nexora/shared";
import type { Tool, ToolResult } from "../types.js";
import type { WorkflowExecutor } from "../../../workflow/executor.js";
import type { WorkflowRunResult } from "../../../workflow/types.js";

const workflowToolInputSchema = z.object({
  workflowId: z.string().describe("The ID of the workflow to execute"),
  triggerSource: z
    .string()
    .optional()
    .describe(
      'Source that triggered the workflow (e.g. "web", "feishu", "cron"). Defaults to "web".',
    ),
});

type WorkflowToolInput = z.infer<typeof workflowToolInputSchema>;

/**
 * Format a WorkflowRunResult into a human-readable summary string.
 */
function formatResult(result: WorkflowRunResult): string {
  const lines: string[] = [
    `工作流 "${result.workflowId}" 执行${result.status === "success" ? "成功" : "失败"}`,
    `运行 ID: ${result.runId}`,
    `总耗时: ${result.totalDurationMs}ms`,
    `总成本: $${result.totalCost.toFixed(4)}`,
    "",
    "步骤详情:",
  ];

  for (const step of result.steps) {
    const statusIcon =
      step.status === "success"
        ? "✓"
        : step.status === "failed"
          ? "✗"
          : "⊘";
    let line = `  ${statusIcon} ${step.stepName}: ${step.status} (${step.durationMs}ms)`;
    if (step.error) {
      line += ` — ${step.error}`;
    }
    lines.push(line);
  }

  return lines.join("\n");
}

/**
 * Factory function that creates a WorkflowTool instance.
 *
 * Dependencies are injected:
 * - executor: WorkflowExecutor for running workflows
 * - workflows: Pre-loaded WorkflowDef list to look up by ID
 */
export function createWorkflowTool(deps: {
  executor: WorkflowExecutor;
  workflows: WorkflowDef[];
}): Tool<WorkflowToolInput> {
  const { executor, workflows } = deps;

  async function call(input: WorkflowToolInput): Promise<ToolResult> {
    // 1. Find the workflow definition by ID
    const def = workflows.find((wf) => wf.id === input.workflowId);
    if (!def) {
      const available = workflows.map((wf) => wf.id).join(", ");
      return {
        success: false,
        output: "",
        error: `工作流 "${input.workflowId}" 未找到。可用的工作流: ${available || "无"}`,
      };
    }

    // 2. Build run context
    const triggerSource = (input.triggerSource ?? "web") as
      | "web"
      | "feishu"
      | "cron";
    const runId = `run_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    const context = {
      workflowId: def.id,
      runId,
      triggerSource,
    };

    // 3. Execute the workflow
    try {
      const result = await executor.execute(def, context);
      const summary = formatResult(result);

      return {
        success: result.status === "success",
        output: summary,
        error:
          result.status === "failed" ? "工作流执行中有步骤失败" : undefined,
      };
    } catch (err) {
      return {
        success: false,
        output: "",
        error: err instanceof Error ? err.message : String(err),
      };
    }
  }

  return {
    name: "workflow",
    description:
      "Trigger a predefined workflow by its ID. Workflows are multi-step automation pipelines that can run scripts, commands, and tools.",
    inputSchema: workflowToolInputSchema,
    call,
    isConcurrencySafe: false,
    isReadOnly: false,
    dangerLevel: "normal",
    toJSON() {
      return {
        name: "workflow",
        description:
          "Trigger a predefined workflow by its ID. Workflows are multi-step automation pipelines that can run scripts, commands, and tools.",
        input_schema: zodToJsonSchema(workflowToolInputSchema, {
          target: "openApi3",
        }) as Record<string, unknown>,
      };
    },
  };
}
