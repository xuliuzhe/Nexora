import { describe, test, expect, beforeAll, afterAll } from "bun:test";
import { mkdtemp, writeFile, rm } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { fileReadTool } from "./fileReadTool";

let tmpDir: string;

beforeAll(async () => {
  tmpDir = await mkdtemp(join(tmpdir(), "fileread-test-"));
});

afterAll(async () => {
  await rm(tmpDir, { recursive: true, force: true });
});

describe("FileReadTool", () => {
  test("reads a text file with line numbers", async () => {
    const filePath = join(tmpDir, "hello.txt");
    await writeFile(filePath, "line1\nline2\nline3\n", "utf-8");

    const result = await fileReadTool.call({ filePath });
    expect(result.success).toBe(true);
    expect(result.output).toContain("1| line1");
    expect(result.output).toContain("2| line2");
    expect(result.output).toContain("3| line3");
  });

  test("supports offset parameter", async () => {
    const filePath = join(tmpDir, "offset.txt");
    await writeFile(filePath, "a\nb\nc\nd\ne\n", "utf-8");

    const result = await fileReadTool.call({ filePath, offset: 3 });
    expect(result.success).toBe(true);
    expect(result.output).toContain("3| c");
    expect(result.output).toContain("4| d");
    expect(result.output).not.toContain("1| a");
  });

  test("supports limit parameter", async () => {
    const filePath = join(tmpDir, "limit.txt");
    await writeFile(filePath, "a\nb\nc\nd\ne\n", "utf-8");

    const result = await fileReadTool.call({ filePath, limit: 2 });
    expect(result.success).toBe(true);
    expect(result.output).toContain("1| a");
    expect(result.output).toContain("2| b");
    expect(result.output).not.toContain("3| c");
  });

  test("supports offset + limit together", async () => {
    const filePath = join(tmpDir, "both.txt");
    await writeFile(filePath, "a\nb\nc\nd\ne\n", "utf-8");

    const result = await fileReadTool.call({ filePath, offset: 2, limit: 2 });
    expect(result.success).toBe(true);
    expect(result.output).toContain("2| b");
    expect(result.output).toContain("3| c");
    expect(result.output).not.toContain("1| a");
    expect(result.output).not.toContain("4| d");
  });

  test("returns error for non-existent file", async () => {
    const result = await fileReadTool.call({
      filePath: join(tmpDir, "nonexistent.txt"),
    });
    expect(result.success).toBe(false);
    expect(result.error).toContain("File not found");
  });

  test("detects binary files", async () => {
    const filePath = join(tmpDir, "binary.dat");
    const buf = Buffer.alloc(256);
    buf[0] = 0x89; // PNG-like header byte
    buf[1] = 0x00; // null byte → binary
    await writeFile(filePath, buf);

    const result = await fileReadTool.call({ filePath });
    expect(result.success).toBe(true);
    expect(result.output).toBe("[Binary file]");
  });

  test("handles empty file", async () => {
    const filePath = join(tmpDir, "empty.txt");
    await writeFile(filePath, "", "utf-8");

    const result = await fileReadTool.call({ filePath });
    expect(result.success).toBe(true);
    expect(result.output).toContain("empty or beyond end of file");
  });

  test("metadata properties are correct", () => {
    expect(fileReadTool.isConcurrencySafe).toBe(true);
    expect(fileReadTool.isReadOnly).toBe(true);
    expect(fileReadTool.dangerLevel).toBe("safe");
  });

  test("toJSON returns valid schema", () => {
    const json = fileReadTool.toJSON();
    expect(json.name).toBe("file_read");
    expect(json.input_schema).toBeDefined();
    expect((json.input_schema as any).properties?.filePath).toBeDefined();
  });
});
