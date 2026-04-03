import { join } from "node:path";
import { appendJsonl } from "../storage/jsonl";
import type { WorkflowRunResult } from "./types";

/**
 * Write a workflow run result as a JSONL trace file.
 *
 * Format:
 * - Line 1: _meta with run info
 * - Lines 2..N: one line per step result
 * - Last line: _done with summary
 *
 * @returns The path to the written trace file.
 */
export async function writeWorkflowTrace(
  result: WorkflowRunResult,
  tracesDir: string,
): Promise<string> {
  const fileName = `workflow-${result.workflowId}-${result.runId}.jsonl`;
  const filePath = join(tracesDir, fileName);

  // _meta line
  await appendJsonl(filePath, {
    _type: "_meta",
    runId: result.runId,
    workflowId: result.workflowId,
    status: result.status,
    totalDurationMs: result.totalDurationMs,
    totalCost: result.totalCost,
    timestamp: new Date().toISOString(),
  });

  // One line per step
  for (const step of result.steps) {
    await appendJsonl(filePath, {
      _type: "step",
      stepName: step.stepName,
      status: step.status,
      output: step.output,
      error: step.error,
      durationMs: step.durationMs,
      cost: step.cost,
    });
  }

  // _done line
  await appendJsonl(filePath, {
    _type: "_done",
    runId: result.runId,
    status: result.status,
    stepsTotal: result.steps.length,
    stepsSuccess: result.steps.filter((s) => s.status === "success").length,
    stepsFailed: result.steps.filter((s) => s.status === "failed").length,
    stepsSkipped: result.steps.filter((s) => s.status === "skipped").length,
  });

  return filePath;
}
