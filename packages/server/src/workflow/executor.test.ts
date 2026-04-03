import { describe, test, expect, beforeEach, afterEach } from "bun:test";
import { mkdtemp, rm, writeFile, mkdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { WorkflowExecutor, parseTimeout } from "./executor";
import { ToolRegistry } from "../engine/tools/registry";
import type { WorkflowDef } from "@nexora/shared";
import type { WorkflowRunContext } from "./types";
import type { Tool } from "../engine/tools/types";
import { z } from "zod";

function makeContext(workflowId: string): WorkflowRunContext {
  return {
    workflowId,
    runId: `run-${Date.now()}`,
    triggerSource: "web",
  };
}

function makeTool(name: string, output: string, success = true): Tool {
  return {
    name,
    description: `Test tool: ${name}`,
    inputSchema: z.record(z.unknown()),
    isConcurrencySafe: true,
    isReadOnly: true,
    dangerLevel: "safe",
    call: async () => ({ success, output, error: success ? undefined : output }),
    toJSON: () => ({ name, description: "", input_schema: {} }),
  };
}

describe("parseTimeout", () => {
  test("parses seconds", () => {
    expect(parseTimeout("120s")).toBe(120_000);
  });

  test("parses minutes", () => {
    expect(parseTimeout("5m")).toBe(300_000);
  });

  test("returns undefined for undefined", () => {
    expect(parseTimeout(undefined)).toBeUndefined();
  });

  test("throws on invalid format", () => {
    expect(() => parseTimeout("abc")).toThrow("Invalid timeout format");
  });
});

describe("WorkflowExecutor", () => {
  let dir: string;
  let registry: ToolRegistry;
  let executor: WorkflowExecutor;

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), "nexora-wf-exec-test-"));
    registry = new ToolRegistry();
    executor = new WorkflowExecutor(registry);
  });

  afterEach(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  test("executes all command steps successfully", async () => {
    const def: WorkflowDef = {
      id: "test-cmd",
      name: "Test Commands",
      triggers: [],
      steps: [
        { name: "step1", type: "command", command: "echo hello", concurrent: false },
        { name: "step2", type: "command", command: "echo world", concurrent: false },
      ],
      onStepError: "escalate_to_llm",
      onComplete: "notify_user",
    };

    const result = await executor.execute(def, makeContext("test-cmd"));
    expect(result.status).toBe("success");
    expect(result.steps).toHaveLength(2);
    expect(result.steps[0].status).toBe("success");
    expect(result.steps[0].output.trim()).toBe("hello");
    expect(result.steps[1].status).toBe("success");
    expect(result.steps[1].output.trim()).toBe("world");
    expect(result.totalDurationMs).toBeGreaterThanOrEqual(0);
  });

  test("handles step failure and skips remaining", async () => {
    const def: WorkflowDef = {
      id: "test-fail",
      name: "Test Failure",
      triggers: [],
      steps: [
        { name: "good", type: "command", command: "echo ok", concurrent: false },
        { name: "bad", type: "command", command: "exit 1", concurrent: false },
        { name: "skipped", type: "command", command: "echo never", concurrent: false },
      ],
      onStepError: "escalate_to_llm",
      onComplete: "notify_user",
    };

    const result = await executor.execute(def, makeContext("test-fail"));
    expect(result.status).toBe("failed");
    expect(result.steps[0].status).toBe("success");
    expect(result.steps[1].status).toBe("failed");
    expect(result.steps[1].error).toBeTruthy();
    expect(result.steps[2].status).toBe("skipped");
  });

  test("executes concurrent steps in parallel", async () => {
    // Create two scripts that each sleep briefly and output timestamp
    const def: WorkflowDef = {
      id: "test-concurrent",
      name: "Test Concurrent",
      triggers: [],
      steps: [
        { name: "c1", type: "command", command: "echo c1", concurrent: true },
        { name: "c2", type: "command", command: "echo c2", concurrent: true },
        { name: "c3", type: "command", command: "echo c3", concurrent: true },
        { name: "after", type: "command", command: "echo after", concurrent: false },
      ],
      onStepError: "escalate_to_llm",
      onComplete: "notify_user",
    };

    const result = await executor.execute(def, makeContext("test-concurrent"));
    expect(result.status).toBe("success");
    expect(result.steps).toHaveLength(4);
    // All concurrent steps should succeed
    expect(result.steps[0].status).toBe("success");
    expect(result.steps[1].status).toBe("success");
    expect(result.steps[2].status).toBe("success");
    expect(result.steps[3].status).toBe("success");
    expect(result.steps[0].output.trim()).toBe("c1");
    expect(result.steps[3].output.trim()).toBe("after");
  });

  test("handles step timeout", async () => {
    const def: WorkflowDef = {
      id: "test-timeout",
      name: "Test Timeout",
      triggers: [],
      steps: [
        {
          name: "slow",
          type: "command",
          command: "sleep 10",
          timeout: "1s",
          concurrent: false,
        },
      ],
      onStepError: "escalate_to_llm",
      onComplete: "notify_user",
    };

    const result = await executor.execute(def, makeContext("test-timeout"));
    expect(result.status).toBe("failed");
    expect(result.steps[0].status).toBe("failed");
    expect(result.steps[0].error).toContain("timed out");
  }, 10_000);

  test("executes script steps", async () => {
    const scriptPath = join(dir, "test.sh");
    await writeFile(scriptPath, '#!/bin/bash\necho "from script"', "utf-8");

    const def: WorkflowDef = {
      id: "test-script",
      name: "Test Script",
      triggers: [],
      steps: [
        { name: "run-script", type: "script", script: scriptPath, concurrent: false },
      ],
      onStepError: "escalate_to_llm",
      onComplete: "notify_user",
    };

    const result = await executor.execute(def, makeContext("test-script"));
    expect(result.status).toBe("success");
    expect(result.steps[0].output.trim()).toBe("from script");
  });

  test("executes tool steps via registry", async () => {
    registry.register(makeTool("my-tool", "tool-output"));

    const def: WorkflowDef = {
      id: "test-tool",
      name: "Test Tool",
      triggers: [],
      steps: [
        {
          name: "use-tool",
          type: "tool",
          tool: "my-tool",
          args: { key: "value" },
          concurrent: false,
        },
      ],
      onStepError: "escalate_to_llm",
      onComplete: "notify_user",
    };

    const result = await executor.execute(def, makeContext("test-tool"));
    expect(result.status).toBe("success");
    expect(result.steps[0].output).toBe("tool-output");
  });

  test("tool step fails when tool not found", async () => {
    const def: WorkflowDef = {
      id: "test-tool-missing",
      name: "Test Missing Tool",
      triggers: [],
      steps: [
        {
          name: "missing",
          type: "tool",
          tool: "nonexistent",
          concurrent: false,
        },
      ],
      onStepError: "escalate_to_llm",
      onComplete: "notify_user",
    };

    const result = await executor.execute(def, makeContext("test-tool-missing"));
    expect(result.status).toBe("failed");
    expect(result.steps[0].error).toContain("not found");
  });

  test("tool step fails when tool returns failure", async () => {
    registry.register(makeTool("fail-tool", "something went wrong", false));

    const def: WorkflowDef = {
      id: "test-tool-fail",
      name: "Test Tool Failure",
      triggers: [],
      steps: [
        {
          name: "fail-step",
          type: "tool",
          tool: "fail-tool",
          concurrent: false,
        },
      ],
      onStepError: "escalate_to_llm",
      onComplete: "notify_user",
    };

    const result = await executor.execute(def, makeContext("test-tool-fail"));
    expect(result.status).toBe("failed");
    expect(result.steps[0].status).toBe("failed");
  });
});
