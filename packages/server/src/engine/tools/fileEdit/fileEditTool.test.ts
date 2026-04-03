import { describe, test, expect, beforeAll, afterAll } from "bun:test";
import { mkdtemp, readFile, writeFile, rm } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { fileEditTool } from "./fileEditTool";

let tmpDir: string;

beforeAll(async () => {
  tmpDir = await mkdtemp(join(tmpdir(), "fileedit-test-"));
});

afterAll(async () => {
  await rm(tmpDir, { recursive: true, force: true });
});

describe("FileEditTool", () => {
  test("replaces first occurrence by default", async () => {
    const filePath = join(tmpDir, "single.txt");
    await writeFile(filePath, "foo bar foo baz", "utf-8");

    const result = await fileEditTool.call({
      filePath,
      oldString: "foo",
      newString: "qux",
    });

    expect(result.success).toBe(true);
    expect(result.output).toContain("Replaced 1 occurrence(s)");

    const content = await readFile(filePath, "utf-8");
    expect(content).toBe("qux bar foo baz");
  });

  test("replaces all occurrences when replaceAll is true", async () => {
    const filePath = join(tmpDir, "multi.txt");
    await writeFile(filePath, "aaa bbb aaa ccc aaa", "utf-8");

    const result = await fileEditTool.call({
      filePath,
      oldString: "aaa",
      newString: "xxx",
      replaceAll: true,
    });

    expect(result.success).toBe(true);
    expect(result.output).toContain("Replaced 3 occurrence(s)");

    const content = await readFile(filePath, "utf-8");
    expect(content).toBe("xxx bbb xxx ccc xxx");
  });

  test("returns error when oldString is not found", async () => {
    const filePath = join(tmpDir, "notfound.txt");
    await writeFile(filePath, "hello world", "utf-8");

    const result = await fileEditTool.call({
      filePath,
      oldString: "missing",
      newString: "replacement",
    });

    expect(result.success).toBe(false);
    expect(result.error).toContain("oldString not found");
  });

  test("handles empty file", async () => {
    const filePath = join(tmpDir, "empty.txt");
    await writeFile(filePath, "", "utf-8");

    const result = await fileEditTool.call({
      filePath,
      oldString: "something",
      newString: "else",
    });

    expect(result.success).toBe(false);
    expect(result.error).toContain("oldString not found");
  });

  test("metadata properties are correct", () => {
    expect(fileEditTool.name).toBe("file_edit");
    expect(fileEditTool.isConcurrencySafe).toBe(false);
    expect(fileEditTool.isReadOnly).toBe(false);
    expect(fileEditTool.dangerLevel).toBe("normal");
  });

  test("toJSON returns valid schema", () => {
    const json = fileEditTool.toJSON();
    expect(json.name).toBe("file_edit");
    expect(json.input_schema).toBeDefined();
    expect((json.input_schema as any).properties?.filePath).toBeDefined();
    expect((json.input_schema as any).properties?.oldString).toBeDefined();
    expect((json.input_schema as any).properties?.newString).toBeDefined();
  });
});
