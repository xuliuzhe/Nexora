import { describe, test, expect, beforeEach, afterEach } from "bun:test";
import { mkdtemp, rm, mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { buildMemoryContext } from "./context";

let tempDir: string;

beforeEach(async () => {
  tempDir = await mkdtemp(join(tmpdir(), "nexora-context-test-"));
});

afterEach(async () => {
  await rm(tempDir, { recursive: true, force: true });
});

describe("buildMemoryContext", () => {
  test("加载全局 MEMORY.md", async () => {
    await writeFile(join(tempDir, "MEMORY.md"), "# 全局记忆\n\n全局内容", "utf-8");

    const ctx = await buildMemoryContext([{ kind: "global" }], tempDir);
    expect(ctx).toContain("全局记忆");
    expect(ctx).toContain("全局内容");
  });

  test("加载项目 MEMORY.md", async () => {
    const projectDir = join(tempDir, "projects", "nexora");
    await mkdir(projectDir, { recursive: true });
    await writeFile(join(projectDir, "MEMORY.md"), "# Nexora 项目记忆", "utf-8");

    const ctx = await buildMemoryContext(
      [{ kind: "project", scopeId: "nexora" }],
      tempDir,
    );
    expect(ctx).toContain("Nexora 项目记忆");
  });

  test("加载工作流 MEMORY.md", async () => {
    const wfDir = join(tempDir, "workflows", "deploy");
    await mkdir(wfDir, { recursive: true });
    await writeFile(join(wfDir, "MEMORY.md"), "# 部署工作流", "utf-8");

    const ctx = await buildMemoryContext(
      [{ kind: "workflow", scopeId: "deploy" }],
      tempDir,
    );
    expect(ctx).toContain("部署工作流");
  });

  test("多作用域合并", async () => {
    await writeFile(join(tempDir, "MEMORY.md"), "# 全局", "utf-8");

    const projectDir = join(tempDir, "projects", "app");
    await mkdir(projectDir, { recursive: true });
    await writeFile(join(projectDir, "MEMORY.md"), "# 项目 App", "utf-8");

    const ctx = await buildMemoryContext(
      [{ kind: "global" }, { kind: "project", scopeId: "app" }],
      tempDir,
    );
    expect(ctx).toContain("全局");
    expect(ctx).toContain("项目 App");
    expect(ctx).toContain("---"); // 分隔符
  });

  test("索引不存在时跳过", async () => {
    const ctx = await buildMemoryContext(
      [{ kind: "global" }, { kind: "project", scopeId: "nonexistent" }],
      tempDir,
    );
    expect(ctx).toBe("");
  });

  test("截断到 200 行", async () => {
    const longContent = Array.from({ length: 300 }, (_, i) => `第 ${i + 1} 行`)
      .join("\n");
    await writeFile(join(tempDir, "MEMORY.md"), longContent, "utf-8");

    const ctx = await buildMemoryContext([{ kind: "global" }], tempDir);
    const lines = ctx.split("\n");
    expect(lines.length).toBe(200);
  });

  test("空 scopes 返回空字符串", async () => {
    const ctx = await buildMemoryContext([], tempDir);
    expect(ctx).toBe("");
  });
});
