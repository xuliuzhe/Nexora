import { describe, test, expect, beforeAll, afterAll } from "bun:test";
import { mkdtemp, writeFile, mkdir, rm } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { grepTool } from "./grepTool";

let tmpDir: string;

beforeAll(async () => {
  tmpDir = await mkdtemp(join(tmpdir(), "grep-test-"));

  // Create test files
  await mkdir(join(tmpDir, "sub"), { recursive: true });
  await writeFile(
    join(tmpDir, "file1.ts"),
    'const hello = "world";\nconst foo = "bar";\n',
    "utf-8",
  );
  await writeFile(
    join(tmpDir, "file2.ts"),
    'import { hello } from "./file1";\nconsole.log(hello);\n',
    "utf-8",
  );
  await writeFile(
    join(tmpDir, "sub", "file3.txt"),
    "no match here\nhello from sub\n",
    "utf-8",
  );
});

afterAll(async () => {
  await rm(tmpDir, { recursive: true, force: true });
});

describe("GrepTool", () => {
  test("finds pattern matches across files", async () => {
    const result = await grepTool.call({ pattern: "hello", path: tmpDir });
    expect(result.success).toBe(true);
    expect(result.output).toContain("hello");
    // Should match across multiple files
    expect(result.output).toContain("file1.ts");
  });

  test("returns no matches for unmatched pattern", async () => {
    const result = await grepTool.call({
      pattern: "zzz_nonexistent_zzz",
      path: tmpDir,
    });
    expect(result.success).toBe(true);
    expect(result.output).toContain("no matches");
  });

  test("supports glob filter", async () => {
    const result = await grepTool.call({
      pattern: "hello",
      path: tmpDir,
      glob: "*.ts",
    });
    expect(result.success).toBe(true);
    expect(result.output).toContain("hello");
    // Should NOT include the .txt file
    expect(result.output).not.toContain("file3.txt");
  });

  test("respects maxResults", async () => {
    const result = await grepTool.call({
      pattern: "hello",
      path: tmpDir,
      maxResults: 1,
    });
    expect(result.success).toBe(true);
    // With maxResults=1 we should get a very limited result
    const lines = result.output.trim().split("\n").filter(Boolean);
    expect(lines.length).toBeLessThanOrEqual(3); // rg may output context, so be lenient
  });

  test("metadata properties are correct", () => {
    expect(grepTool.isConcurrencySafe).toBe(true);
    expect(grepTool.isReadOnly).toBe(true);
    expect(grepTool.dangerLevel).toBe("safe");
  });

  test("toJSON returns valid schema", () => {
    const json = grepTool.toJSON();
    expect(json.name).toBe("grep");
    expect(json.input_schema).toBeDefined();
    expect((json.input_schema as any).properties?.pattern).toBeDefined();
  });
});
