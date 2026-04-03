import { describe, test, expect, beforeAll, afterAll } from "bun:test";
import { mkdtemp, readFile, rm, stat } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { fileWriteTool } from "./fileWriteTool";

let tmpDir: string;

beforeAll(async () => {
  tmpDir = await mkdtemp(join(tmpdir(), "filewrite-test-"));
});

afterAll(async () => {
  await rm(tmpDir, { recursive: true, force: true });
});

describe("FileWriteTool", () => {
  test("writes a new file", async () => {
    const filePath = join(tmpDir, "new.txt");
    const result = await fileWriteTool.call({
      filePath,
      content: "hello\nworld\n",
    });

    expect(result.success).toBe(true);
    expect(result.output).toContain("File written:");
    expect(result.output).toContain("3 lines");

    const content = await readFile(filePath, "utf-8");
    expect(content).toBe("hello\nworld\n");
  });

  test("overwrites an existing file", async () => {
    const filePath = join(tmpDir, "overwrite.txt");
    await fileWriteTool.call({ filePath, content: "original" });

    const result = await fileWriteTool.call({ filePath, content: "replaced" });
    expect(result.success).toBe(true);

    const content = await readFile(filePath, "utf-8");
    expect(content).toBe("replaced");
  });

  test("creates parent directories automatically", async () => {
    const filePath = join(tmpDir, "deep", "nested", "dir", "file.txt");
    const result = await fileWriteTool.call({
      filePath,
      content: "deep content",
    });

    expect(result.success).toBe(true);
    const content = await readFile(filePath, "utf-8");
    expect(content).toBe("deep content");
  });

  test("handles empty content", async () => {
    const filePath = join(tmpDir, "empty.txt");
    const result = await fileWriteTool.call({ filePath, content: "" });

    expect(result.success).toBe(true);
    expect(result.output).toContain("1 lines");

    const content = await readFile(filePath, "utf-8");
    expect(content).toBe("");
  });

  test("metadata properties are correct", () => {
    expect(fileWriteTool.isConcurrencySafe).toBe(false);
    expect(fileWriteTool.isReadOnly).toBe(false);
    expect(fileWriteTool.dangerLevel).toBe("normal");
  });

  test("toJSON returns valid schema", () => {
    const json = fileWriteTool.toJSON();
    expect(json.name).toBe("file_write");
    expect(json.input_schema).toBeDefined();
    expect((json.input_schema as any).properties?.filePath).toBeDefined();
    expect((json.input_schema as any).properties?.content).toBeDefined();
  });
});
