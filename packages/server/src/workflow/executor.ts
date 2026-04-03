import { dirname } from "node:path";
import type { WorkflowDef, WorkflowStep } from "@nexora/shared";
import type { ToolRegistry } from "../engine/tools/registry";
import type {
  WorkflowRunContext,
  StepResult,
  WorkflowRunResult,
} from "./types";

/**
 * Parse a timeout string like "120s" or "5m" into milliseconds.
 * Supported units: s (seconds), m (minutes).
 * Returns undefined if the string is not provided.
 */
export function parseTimeout(timeout?: string): number | undefined {
  if (!timeout) return undefined;
  const match = timeout.match(/^(\d+)(s|m)$/);
  if (!match) {
    throw new Error(`Invalid timeout format: "${timeout}". Use e.g. "120s" or "5m".`);
  }
  const value = parseInt(match[1], 10);
  const unit = match[2];
  return unit === "m" ? value * 60_000 : value * 1_000;
}

export class WorkflowExecutor {
  constructor(private toolRegistry: ToolRegistry) {}

  async execute(
    def: WorkflowDef,
    context: WorkflowRunContext,
  ): Promise<WorkflowRunResult> {
    const startTime = Date.now();
    const stepResults: StepResult[] = [];
    let failed = false;

    // Group consecutive concurrent steps together
    const groups = this.groupSteps(def.steps);

    for (const group of groups) {
      if (failed) {
        // Skip remaining steps after a failure
        for (const step of group) {
          stepResults.push({
            stepName: step.name,
            status: "skipped",
            output: "",
            durationMs: 0,
            cost: 0,
          });
        }
        continue;
      }

      if (group.length === 1 && !group[0].concurrent) {
        // Sequential step
        const result = await this.executeStep(group[0], def);
        stepResults.push(result);
        if (result.status === "failed") {
          failed = true;
        }
      } else {
        // Concurrent group — execute in parallel
        const results = await Promise.all(
          group.map((step) => this.executeStep(step, def)),
        );
        stepResults.push(...results);
        if (results.some((r) => r.status === "failed")) {
          failed = true;
        }
      }
    }

    const totalDurationMs = Date.now() - startTime;
    const totalCost = stepResults.reduce((sum, r) => sum + r.cost, 0);

    return {
      runId: context.runId,
      workflowId: def.id,
      status: failed ? "failed" : "success",
      steps: stepResults,
      totalDurationMs,
      totalCost,
    };
  }

  /**
   * Group consecutive concurrent steps together.
   * Non-concurrent steps become single-element groups.
   */
  private groupSteps(steps: WorkflowStep[]): WorkflowStep[][] {
    const groups: WorkflowStep[][] = [];
    let currentConcurrent: WorkflowStep[] = [];

    for (const step of steps) {
      if (step.concurrent) {
        currentConcurrent.push(step);
      } else {
        if (currentConcurrent.length > 0) {
          groups.push(currentConcurrent);
          currentConcurrent = [];
        }
        groups.push([step]);
      }
    }

    if (currentConcurrent.length > 0) {
      groups.push(currentConcurrent);
    }

    return groups;
  }

  /**
   * Execute a single workflow step.
   */
  private async executeStep(
    step: WorkflowStep,
    def: WorkflowDef,
  ): Promise<StepResult> {
    const startTime = Date.now();
    const timeoutMs = parseTimeout(step.timeout);

    try {
      const resultPromise = this.runStep(step, def);
      const output = timeoutMs
        ? await withTimeout(resultPromise, timeoutMs, step.name)
        : await resultPromise;

      return {
        stepName: step.name,
        status: "success",
        output,
        durationMs: Date.now() - startTime,
        cost: 0,
      };
    } catch (err) {
      const error = err instanceof Error ? err.message : String(err);
      return {
        stepName: step.name,
        status: "failed",
        output: "",
        error,
        durationMs: Date.now() - startTime,
        cost: 0,
      };
    }
  }

  /**
   * Run a step according to its type.
   */
  private async runStep(step: WorkflowStep, def: WorkflowDef): Promise<string> {
    switch (step.type) {
      case "script":
        return this.runScript(step, def);
      case "command":
        return this.runCommand(step, def);
      case "tool":
        return this.runTool(step);
      case "llm_decision":
        // LLM decision steps are a future feature — skip for now
        return "llm_decision not implemented";
      default:
        throw new Error(`Unknown step type: ${step.type}`);
    }
  }

  /**
   * Execute a script step using Bun.spawn.
   * The working directory is the directory containing the workflow YAML.
   */
  private async runScript(
    step: WorkflowStep,
    _def: WorkflowDef,
  ): Promise<string> {
    if (!step.script) {
      throw new Error(`Step "${step.name}" is type "script" but has no script field`);
    }
    return this.spawn(["bash", step.script]);
  }

  /**
   * Execute a command step using Bun.spawn with bash -c.
   */
  private async runCommand(
    step: WorkflowStep,
    _def: WorkflowDef,
  ): Promise<string> {
    if (!step.command) {
      throw new Error(`Step "${step.name}" is type "command" but has no command field`);
    }
    return this.spawn(["bash", "-c", step.command]);
  }

  /**
   * Execute a tool step by looking up the tool in the registry.
   */
  private async runTool(step: WorkflowStep): Promise<string> {
    if (!step.tool) {
      throw new Error(`Step "${step.name}" is type "tool" but has no tool field`);
    }
    const tool = this.toolRegistry.get(step.tool);
    if (!tool) {
      throw new Error(`Tool "${step.tool}" not found in registry`);
    }
    const result = await tool.call(step.args ?? {});
    if (!result.success) {
      throw new Error(result.error ?? `Tool "${step.tool}" returned failure`);
    }
    return result.output;
  }

  /**
   * Spawn a subprocess and return its stdout.
   * Throws on non-zero exit code.
   */
  private async spawn(cmd: string[], cwd?: string): Promise<string> {
    const proc = Bun.spawn(cmd, {
      cwd,
      stdout: "pipe",
      stderr: "pipe",
    });

    const [stdout, stderr] = await Promise.all([
      new Response(proc.stdout).text(),
      new Response(proc.stderr).text(),
    ]);

    const exitCode = await proc.exited;

    if (exitCode !== 0) {
      throw new Error(
        `Command exited with code ${exitCode}: ${stderr || stdout}`,
      );
    }

    return stdout;
  }
}

/**
 * Wrap a promise with a timeout. Rejects if the promise doesn't resolve in time.
 */
function withTimeout<T>(
  promise: Promise<T>,
  ms: number,
  stepName: string,
): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(
      () => reject(new Error(`Step "${stepName}" timed out after ${ms}ms`)),
      ms,
    );

    promise
      .then((value) => {
        clearTimeout(timer);
        resolve(value);
      })
      .catch((err) => {
        clearTimeout(timer);
        reject(err);
      });
  });
}
