import { describe, test, expect } from "bun:test";
import { bashTool } from "./bashTool";

describe("BashTool", () => {
  test("echo command succeeds", async () => {
    const result = await bashTool.call({ command: "echo hello world" });
    expect(result.success).toBe(true);
    expect(result.output.trim()).toBe("hello world");
  });

  test("exit 1 returns failure", async () => {
    const result = await bashTool.call({ command: "exit 1" });
    expect(result.success).toBe(false);
    expect(result.error).toBeDefined();
  });

  test("timeout kills long-running process", async () => {
    const start = Date.now();
    const result = await bashTool.call({
      command: "sleep 10",
      timeout: 1000,
    });
    const elapsed = Date.now() - start;

    expect(result.success).toBe(false);
    expect(result.error).toContain("timeout");
    expect(elapsed).toBeLessThan(5000);
  });

  test("captures stderr output", async () => {
    const result = await bashTool.call({
      command: "echo error-msg >&2 && exit 1",
    });
    expect(result.success).toBe(false);
    expect(result.output).toContain("error-msg");
  });

  test("has dangerous dangerLevel", () => {
    expect(bashTool.dangerLevel).toBe("dangerous");
  });

  test("toJSON returns valid schema", () => {
    const json = bashTool.toJSON();
    expect(json.name).toBe("bash");
    expect(json.input_schema).toBeDefined();
    expect((json.input_schema as any).properties?.command).toBeDefined();
  });
});
