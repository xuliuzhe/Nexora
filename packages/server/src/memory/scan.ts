import { readdir, stat, open } from "node:fs/promises";
import { join, resolve } from "node:path";
import { parseFrontmatter } from "./frontmatter.js";
import type { MemoryFile } from "./types.js";

const MAX_FILES = 200;
const MAX_HEAD_LINES = 30;

/**
 * 递归扫描目录下所有 .md 文件（排除 MEMORY.md），
 * 只读前 30 行提取 frontmatter，按 mtime 降序排列。
 * 最多返回 200 个文件。
 */
export async function scanMemoryFiles(dir: string): Promise<MemoryFile[]> {
  const absDir = resolve(dir);
  const files: MemoryFile[] = [];

  await walk(absDir, files);

  // 按 updatedAt 降序排列
  files.sort(
    (a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime(),
  );

  return files.slice(0, MAX_FILES);
}

async function walk(dir: string, results: MemoryFile[]): Promise<void> {
  let entries;
  try {
    entries = await readdir(dir, { withFileTypes: true });
  } catch {
    return;
  }

  for (const entry of entries) {
    const fullPath = join(dir, entry.name);

    if (entry.isDirectory()) {
      await walk(fullPath, results);
      continue;
    }

    if (
      !entry.isFile() ||
      !entry.name.endsWith(".md") ||
      entry.name === "MEMORY.md"
    ) {
      continue;
    }

    try {
      const memFile = await readMemoryHead(fullPath);
      if (memFile) {
        results.push(memFile);
      }
    } catch {
      // 读取失败则跳过
    }
  }
}

/**
 * 只读文件前 MAX_HEAD_LINES 行来提取 frontmatter 元数据。
 */
async function readMemoryHead(filePath: string): Promise<MemoryFile | null> {
  const fileStat = await stat(filePath);
  const mtime = fileStat.mtime.toISOString().split("T")[0]!;

  const fd = await open(filePath, "r");
  try {
    const headLines: string[] = [];
    // 读取文件前 4KB（足够覆盖 30 行 frontmatter）
    const buf = Buffer.alloc(4096);
    const { bytesRead } = await fd.read(buf, 0, 4096, 0);
    const text = buf.toString("utf-8", 0, bytesRead);
    const allLines = text.split("\n");
    for (let i = 0; i < Math.min(allLines.length, MAX_HEAD_LINES); i++) {
      headLines.push(allLines[i]!);
    }

    const headContent = headLines.join("\n");
    const { meta } = parseFrontmatter(headContent);

    return {
      path: filePath,
      name: meta.name ?? "",
      description: meta.description ?? "",
      type: meta.type ?? "",
      updatedAt: meta.updatedAt ?? mtime,
    };
  } finally {
    await fd.close();
  }
}
