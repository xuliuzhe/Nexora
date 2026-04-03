import { describe, test, expect, beforeEach, afterEach } from "bun:test";
import { mkdtemp, rm, writeFile, mkdir } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { scanMemoryFiles } from "./scan";

let tempDir: string;

beforeEach(async () => {
  tempDir = await mkdtemp(join(tmpdir(), "nexora-scan-test-"));
});

afterEach(async () => {
  await rm(tempDir, { recursive: true, force: true });
});

describe("scanMemoryFiles", () => {
  test("扫描包含 frontmatter 的 .md 文件", async () => {
    await writeFile(
      join(tempDir, "arch.md"),
      `---
name: 项目架构
description: 技术栈概述
type: knowledge
---

内容`,
      "utf-8",
    );

    const files = await scanMemoryFiles(tempDir);
    expect(files).toHaveLength(1);
    expect(files[0]!.name).toBe("项目架构");
    expect(files[0]!.description).toBe("技术栈概述");
    expect(files[0]!.type).toBe("knowledge");
    expect(files[0]!.path).toBe(join(tempDir, "arch.md"));
  });

  test("排除 MEMORY.md 文件", async () => {
    await writeFile(join(tempDir, "MEMORY.md"), "# 索引", "utf-8");
    await writeFile(
      join(tempDir, "note.md"),
      `---
name: 笔记
description: 测试
type: experience
---

笔记内容`,
      "utf-8",
    );

    const files = await scanMemoryFiles(tempDir);
    expect(files).toHaveLength(1);
    expect(files[0]!.name).toBe("笔记");
  });

  test("递归扫描子目录", async () => {
    const subDir = join(tempDir, "sub");
    await mkdir(subDir, { recursive: true });

    await writeFile(
      join(subDir, "deep.md"),
      `---
name: 深层记忆
description: 子目录中的文件
type: preference
---

内容`,
      "utf-8",
    );

    const files = await scanMemoryFiles(tempDir);
    expect(files).toHaveLength(1);
    expect(files[0]!.name).toBe("深层记忆");
  });

  test("空目录返回空数组", async () => {
    const files = await scanMemoryFiles(tempDir);
    expect(files).toHaveLength(0);
  });

  test("不存在的目录返回空数组", async () => {
    const files = await scanMemoryFiles(join(tempDir, "nonexistent"));
    expect(files).toHaveLength(0);
  });

  test("没有 frontmatter 的文件返回空字段", async () => {
    await writeFile(join(tempDir, "plain.md"), "# 纯文本\n\n没有 frontmatter", "utf-8");

    const files = await scanMemoryFiles(tempDir);
    expect(files).toHaveLength(1);
    expect(files[0]!.name).toBe("");
    expect(files[0]!.description).toBe("");
  });

  test("按 mtime 降序排列", async () => {
    await writeFile(
      join(tempDir, "old.md"),
      `---\nname: 旧文件\ndescription: 先创建\ntype: knowledge\n---\n\n旧`,
      "utf-8",
    );

    // 等待一小段时间确保 mtime 不同
    await new Promise((r) => setTimeout(r, 50));

    await writeFile(
      join(tempDir, "new.md"),
      `---\nname: 新文件\ndescription: 后创建\ntype: knowledge\n---\n\n新`,
      "utf-8",
    );

    const files = await scanMemoryFiles(tempDir);
    expect(files).toHaveLength(2);
    expect(files[0]!.name).toBe("新文件");
    expect(files[1]!.name).toBe("旧文件");
  });
});
