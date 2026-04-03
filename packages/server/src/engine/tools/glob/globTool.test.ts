import { describe, test, expect, beforeAll, afterAll } from "bun:test";
import { mkdtemp, writeFile, mkdir, rm } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { globTool } from "./globTool";

let tmpDir: string;

beforeAll(async () => {
  tmpDir = await mkdtemp(join(tmpdir(), "glob-test-"));

  // Create test file structure
  await mkdir(join(tmpDir, "src", "utils"), { recursive: true });
  await mkdir(join(tmpDir, "docs"), { recursive: true });

  await writeFile(join(tmpDir, "src", "index.ts"), "export {};", "utf-8");
  await writeFile(join(tmpDir, "src", "app.ts"), "export {};", "utf-8");
  await writeFile(join(tmpDir, "src", "utils", "helpers.ts"), "export {};", "utf-8");
  await writeFile(join(tmpDir, "docs", "readme.md"), "# Docs", "utf-8");
  await writeFile(join(tmpDir, "package.json"), "{}", "utf-8");
});

afterAll(async () => {
  await rm(tmpDir, { recursive: true, force: true });
});

describe("GlobTool", () => {
  test("matches files with ** pattern", async () => {
    const result = await globTool.call({
      pattern: "**/*.ts",
      path: tmpDir,
    });
    expect(result.success).toBe(true);
    expect(result.output).toContain("index.ts");
    expect(result.output).toContain("app.ts");
    expect(result.output).toContain("helpers.ts");
    expect(result.output).not.toContain("readme.md");
  });

  test("matches files in specific subdirectory", async () => {
    const result = await globTool.call({
      pattern: "src/*.ts",
      path: tmpDir,
    });
    expect(result.success).toBe(true);
    expect(result.output).toContain("index.ts");
    expect(result.output).toContain("app.ts");
    // helpers.ts is in src/utils/, not directly in src/
    expect(result.output).not.toContain("helpers.ts");
  });

  test("matches markdown files", async () => {
    const result = await globTool.call({
      pattern: "**/*.md",
      path: tmpDir,
    });
    expect(result.success).toBe(true);
    expect(result.output).toContain("readme.md");
    expect(result.output).not.toContain(".ts");
  });

  test("returns no matches for unmatched pattern", async () => {
    const result = await globTool.call({
      pattern: "**/*.xyz",
      path: tmpDir,
    });
    expect(result.success).toBe(true);
    expect(result.output).toContain("no matches");
  });

  test("results are sorted", async () => {
    const result = await globTool.call({
      pattern: "**/*.ts",
      path: tmpDir,
    });
    expect(result.success).toBe(true);
    const lines = result.output.trim().split("\n");
    const sorted = [...lines].sort();
    expect(lines).toEqual(sorted);
  });

  test("metadata properties are correct", () => {
    expect(globTool.isConcurrencySafe).toBe(true);
    expect(globTool.isReadOnly).toBe(true);
    expect(globTool.dangerLevel).toBe("safe");
  });

  test("toJSON returns valid schema", () => {
    const json = globTool.toJSON();
    expect(json.name).toBe("glob");
    expect(json.input_schema).toBeDefined();
    expect((json.input_schema as any).properties?.pattern).toBeDefined();
  });
});
