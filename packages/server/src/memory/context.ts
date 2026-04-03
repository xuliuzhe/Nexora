import { readFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import type { MemoryScope } from "./types.js";

const MAX_LINES = 200;

/**
 * 根据作用域加载对应的 MEMORY.md 索引，拼接并截断到 200 行。
 * 返回可直接注入 system prompt 的字符串。
 */
export async function buildMemoryContext(
  scopes: MemoryScope[],
  memoryBaseDir: string,
): Promise<string> {
  const baseDir = resolve(memoryBaseDir);
  const sections: string[] = [];

  for (const scope of scopes) {
    const indexPath = getIndexPath(baseDir, scope);
    try {
      const content = await readFile(indexPath, "utf-8");
      sections.push(content.trim());
    } catch {
      // 索引文件不存在则跳过
    }
  }

  if (sections.length === 0) {
    return "";
  }

  const combined = sections.join("\n\n---\n\n");
  const lines = combined.split("\n");

  if (lines.length <= MAX_LINES) {
    return combined;
  }

  return lines.slice(0, MAX_LINES).join("\n");
}

function getIndexPath(baseDir: string, scope: MemoryScope): string {
  switch (scope.kind) {
    case "global":
      return join(baseDir, "MEMORY.md");
    case "project":
      return join(baseDir, "projects", scope.scopeId ?? "", "MEMORY.md");
    case "workflow":
      return join(baseDir, "workflows", scope.scopeId ?? "", "MEMORY.md");
  }
}
