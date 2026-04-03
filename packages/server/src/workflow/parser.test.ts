import { describe, test, expect, beforeEach, afterEach } from "bun:test";
import { mkdtemp, rm, writeFile, mkdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { loadWorkflow, loadWorkflowsFromDir } from "./parser";

describe("workflow parser", () => {
  let dir: string;

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), "nexora-wf-parser-test-"));
  });

  afterEach(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  test("loadWorkflow parses a valid YAML file", async () => {
    const yaml = `
id: test-wf
name: "Test Workflow"
triggers:
  - "test*"
steps:
  - name: step1
    type: command
    command: "echo hello"
on_step_error: escalate_to_llm
`;
    const filePath = join(dir, "workflow.yaml");
    await writeFile(filePath, yaml, "utf-8");

    const wf = await loadWorkflow(filePath);
    expect(wf.id).toBe("test-wf");
    expect(wf.name).toBe("Test Workflow");
    expect(wf.triggers).toEqual(["test*"]);
    expect(wf.steps).toHaveLength(1);
    expect(wf.steps[0].name).toBe("step1");
    expect(wf.steps[0].type).toBe("command");
    expect(wf.steps[0].command).toBe("echo hello");
    expect(wf.onStepError).toBe("escalate_to_llm");
  });

  test("loadWorkflow applies defaults", async () => {
    const yaml = `
id: minimal
name: "Minimal"
steps:
  - name: s1
    script: run.sh
`;
    const filePath = join(dir, "minimal.yaml");
    await writeFile(filePath, yaml, "utf-8");

    const wf = await loadWorkflow(filePath);
    expect(wf.triggers).toEqual([]);
    expect(wf.steps[0].type).toBe("script");
    expect(wf.steps[0].concurrent).toBe(false);
    expect(wf.onStepError).toBe("escalate_to_llm");
    expect(wf.onComplete).toBe("notify_user");
  });

  test("loadWorkflow rejects invalid YAML", async () => {
    const yaml = `
name: "No ID"
steps: []
`;
    const filePath = join(dir, "bad.yaml");
    await writeFile(filePath, yaml, "utf-8");

    expect(loadWorkflow(filePath)).rejects.toThrow("Invalid workflow definition");
  });

  test("loadWorkflow throws for missing file", async () => {
    expect(loadWorkflow(join(dir, "nope.yaml"))).rejects.toThrow(
      "Workflow file not found",
    );
  });

  test("loadWorkflow handles concurrent and timeout fields", async () => {
    const yaml = `
id: concurrent-wf
name: "Concurrent"
steps:
  - name: fast1
    type: command
    command: "echo a"
    concurrent: true
  - name: fast2
    type: command
    command: "echo b"
    concurrent: true
    timeout: "30s"
`;
    const filePath = join(dir, "concurrent.yaml");
    await writeFile(filePath, yaml, "utf-8");

    const wf = await loadWorkflow(filePath);
    expect(wf.steps).toHaveLength(2);
    expect(wf.steps[0].concurrent).toBe(true);
    expect(wf.steps[1].concurrent).toBe(true);
    expect(wf.steps[1].timeout).toBe("30s");
  });

  test("loadWorkflowsFromDir loads all YAML files", async () => {
    const yaml1 = `
id: wf1
name: "WF1"
steps:
  - name: s1
    type: command
    command: "echo 1"
`;
    const yaml2 = `
id: wf2
name: "WF2"
steps:
  - name: s2
    type: command
    command: "echo 2"
`;
    await writeFile(join(dir, "wf1.yaml"), yaml1, "utf-8");
    await writeFile(join(dir, "wf2.yml"), yaml2, "utf-8");
    // Non-YAML file should be ignored
    await writeFile(join(dir, "readme.txt"), "ignore me", "utf-8");

    const workflows = await loadWorkflowsFromDir(dir);
    expect(workflows).toHaveLength(2);
    const ids = workflows.map((w) => w.id).sort();
    expect(ids).toEqual(["wf1", "wf2"]);
  });

  test("loadWorkflowsFromDir returns empty for empty dir", async () => {
    const emptyDir = join(dir, "empty");
    await mkdir(emptyDir);
    const workflows = await loadWorkflowsFromDir(emptyDir);
    expect(workflows).toEqual([]);
  });
});
