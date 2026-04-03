import { mkdir, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { formatFrontmatter } from "./frontmatter.js";

/**
 * 写入记忆 Markdown 文件到指定目录。
 * 自动创建不存在的目录。
 * @returns 写入文件的绝对路径
 */
export async function writeMemory(
  dir: string,
  filename: string,
  meta: Record<string, string>,
  body: string,
): Promise<string> {
  const absDir = resolve(dir);
  await mkdir(absDir, { recursive: true });

  const filePath = join(absDir, filename);
  const content = formatFrontmatter(meta, body);
  await writeFile(filePath, content, "utf-8");

  return filePath;
}
