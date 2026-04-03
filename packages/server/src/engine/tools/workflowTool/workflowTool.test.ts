import { describe, test, expect } from "bun:test";
import type { WorkflowDef } from "@nexora/shared";
import type { WorkflowRunResult, WorkflowRunContext } from "../../../workflow/types.js";
import { createWorkflowTool } from "./workflowTool.js";

// ---------------------------------------------------------------------------
// Helpers: mock WorkflowExecutor & sample workflows
// ---------------------------------------------------------------------------

function sampleWorkflow(overrides?: Partial<WorkflowDef>): WorkflowDef {
  return {
    id: "deploy-prod",
    name: "Deploy to Production",
    triggers: ["manual"],
    steps: [
      { name: "build", type: "command", command: "npm run build", concurrent: false },
      { name: "test", type: "command", command: "npm test", concurrent: false },
    ],
    onStepError: "escalate_to_llm",
    onComplete: "notify_user",
    ...overrides,
  };
}

function createMockExecutor(
  impl?: (def: WorkflowDef, ctx: WorkflowRunContext) => Promise<WorkflowRunResult>,
) {
  const defaultImpl = async (
    def: WorkflowDef,
    ctx: WorkflowRunContext,
  ): Promise<WorkflowRunResult> => ({
    runId: ctx.runId,
    workflowId: def.id,
    status: "success",
    steps: def.steps.map((s) => ({
      stepName: s.name,
      status: "success" as const,
      output: "ok",
      durationMs: 100,
      cost: 0,
    })),
    totalDurationMs: 200,
    totalCost: 0,
  });

  return {
    execute: impl ?? defaultImpl,
  };
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe("createWorkflowTool", () => {
  test("successfully executes a workflow and returns summary", async () => {
    const wf = sampleWorkflow();
    const executor = createMockExecutor();

    const tool = createWorkflowTool({
      executor: executor as any,
      workflows: [wf],
    });

    const result = await tool.call({ workflowId: "deploy-prod" });

    expect(result.success).toBe(true);
    expect(result.output).toContain("deploy-prod");
    expect(result.output).toContain("成功");
    expect(result.output).toContain("build");
    expect(result.output).toContain("test");
  });

  test("returns error when workflow is not found", async () => {
    const wf = sampleWorkflow({ id: "deploy-staging" });
    const executor = createMockExecutor();

    const tool = createWorkflowTool({
      executor: executor as any,
      workflows: [wf],
    });

    const result = await tool.call({ workflowId: "non-existent" });

    expect(result.success).toBe(false);
    expect(result.error).toContain("non-existent");
    expect(result.error).toContain("未找到");
    expect(result.error).toContain("deploy-staging");
  });

  test("returns error when no workflows are available", async () => {
    const executor = createMockExecutor();

    const tool = createWorkflowTool({
      executor: executor as any,
      workflows: [],
    });

    const result = await tool.call({ workflowId: "any" });

    expect(result.success).toBe(false);
    expect(result.error).toContain("未找到");
    expect(result.error).toContain("无");
  });

  test("passes triggerSource to executor context", async () => {
    const wf = sampleWorkflow();
    let capturedCtx: WorkflowRunContext | null = null;

    const executor = createMockExecutor(async (def, ctx) => {
      capturedCtx = ctx;
      return {
        runId: ctx.runId,
        workflowId: def.id,
        status: "success",
        steps: [],
        totalDurationMs: 0,
        totalCost: 0,
      };
    });

    const tool = createWorkflowTool({
      executor: executor as any,
      workflows: [wf],
    });

    await tool.call({ workflowId: "deploy-prod", triggerSource: "feishu" });

    expect(capturedCtx).not.toBeNull();
    expect(capturedCtx!.triggerSource).toBe("feishu");
    expect(capturedCtx!.workflowId).toBe("deploy-prod");
  });

  test("defaults triggerSource to web", async () => {
    const wf = sampleWorkflow();
    let capturedCtx: WorkflowRunContext | null = null;

    const executor = createMockExecutor(async (def, ctx) => {
      capturedCtx = ctx;
      return {
        runId: ctx.runId,
        workflowId: def.id,
        status: "success",
        steps: [],
        totalDurationMs: 0,
        totalCost: 0,
      };
    });

    const tool = createWorkflowTool({
      executor: executor as any,
      workflows: [wf],
    });

    await tool.call({ workflowId: "deploy-prod" });

    expect(capturedCtx!.triggerSource).toBe("web");
  });

  test("reports failure when workflow execution has failed steps", async () => {
    const wf = sampleWorkflow();

    const executor = createMockExecutor(async (def, ctx) => ({
      runId: ctx.runId,
      workflowId: def.id,
      status: "failed",
      steps: [
        { stepName: "build", status: "success", output: "ok", durationMs: 100, cost: 0 },
        {
          stepName: "test",
          status: "failed",
          output: "",
          error: "Tests failed",
          durationMs: 50,
          cost: 0,
        },
      ],
      totalDurationMs: 150,
      totalCost: 0,
    }));

    const tool = createWorkflowTool({
      executor: executor as any,
      workflows: [wf],
    });

    const result = await tool.call({ workflowId: "deploy-prod" });

    expect(result.success).toBe(false);
    expect(result.error).toContain("步骤失败");
    expect(result.output).toContain("失败");
    expect(result.output).toContain("Tests failed");
  });

  test("handles executor throwing an error", async () => {
    const wf = sampleWorkflow();

    const executor = createMockExecutor(async () => {
      throw new Error("网络连接失败");
    });

    const tool = createWorkflowTool({
      executor: executor as any,
      workflows: [wf],
    });

    const result = await tool.call({ workflowId: "deploy-prod" });

    expect(result.success).toBe(false);
    expect(result.error).toBe("网络连接失败");
  });

  test("isConcurrencySafe is false", () => {
    const tool = createWorkflowTool({
      executor: createMockExecutor() as any,
      workflows: [],
    });

    expect(tool.isConcurrencySafe).toBe(false);
  });

  test("dangerLevel is normal", () => {
    const tool = createWorkflowTool({
      executor: createMockExecutor() as any,
      workflows: [],
    });

    expect(tool.dangerLevel).toBe("normal");
  });

  test("toJSON returns valid schema", () => {
    const tool = createWorkflowTool({
      executor: createMockExecutor() as any,
      workflows: [],
    });

    const json = tool.toJSON();
    expect(json.name).toBe("workflow");
    expect(json.description).toBeDefined();
    expect(json.input_schema).toBeDefined();
    expect(json.input_schema.type).toBe("object");
    expect((json.input_schema as any).properties?.workflowId).toBeDefined();
    expect((json.input_schema as any).properties?.triggerSource).toBeDefined();
  });
});
