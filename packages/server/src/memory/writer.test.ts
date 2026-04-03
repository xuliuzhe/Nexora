import { describe, test, expect, beforeEach, afterEach } from "bun:test";
import { mkdtemp, rm, readFile } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { writeMemory } from "./writer";
import { parseFrontmatter } from "./frontmatter";

let tempDir: string;

beforeEach(async () => {
  tempDir = await mkdtemp(join(tmpdir(), "nexora-writer-test-"));
});

afterEach(async () => {
  await rm(tempDir, { recursive: true, force: true });
});

describe("writeMemory", () => {
  test("写入记忆文件并返回路径", async () => {
    const meta = {
      name: "测试记忆",
      description: "写入测试",
      type: "knowledge",
    };
    const body = "这是记忆内容";

    const filePath = await writeMemory(tempDir, "test.md", meta, body);

    expect(filePath).toBe(join(tempDir, "test.md"));

    const content = await readFile(filePath, "utf-8");
    const parsed = parseFrontmatter(content);
    expect(parsed.meta.name).toBe("测试记忆");
    expect(parsed.meta.description).toBe("写入测试");
    expect(parsed.meta.type).toBe("knowledge");
    expect(parsed.body).toBe("这是记忆内容");
  });

  test("自动创建不存在的目录", async () => {
    const deepDir = join(tempDir, "a", "b", "c");
    const filePath = await writeMemory(deepDir, "deep.md", { name: "深层" }, "内容");

    expect(filePath).toBe(join(deepDir, "deep.md"));

    const content = await readFile(filePath, "utf-8");
    expect(content).toContain("name: 深层");
  });

  test("覆盖已存在的文件", async () => {
    await writeMemory(tempDir, "over.md", { name: "第一版" }, "初始内容");
    await writeMemory(tempDir, "over.md", { name: "第二版" }, "更新内容");

    const content = await readFile(join(tempDir, "over.md"), "utf-8");
    const parsed = parseFrontmatter(content);
    expect(parsed.meta.name).toBe("第二版");
    expect(parsed.body).toBe("更新内容");
  });
});
