import type { LLMClient } from "../engine/api/types.js";
import { scanMemoryFiles } from "./scan.js";

const MAX_RESULTS = 5;

/**
 * 两阶段记忆搜索：
 *   阶段 1 — 扫描记忆文件获取摘要清单
 *   阶段 2 — 调用 LLM 从清单中筛选与查询相关的文件
 *
 * 最多返回 5 个相关文件路径。
 */
export async function findRelevantMemories(
  query: string,
  memoryDir: string,
  client: LLMClient,
): Promise<string[]> {
  // 阶段 1：扫描
  const files = await scanMemoryFiles(memoryDir);
  if (files.length === 0) {
    return [];
  }

  // 构建摘要清单
  const listing = files
    .map(
      (f, i) =>
        `${i + 1}. path: ${f.path}\n   name: ${f.name}\n   description: ${f.description}\n   type: ${f.type}`,
    )
    .join("\n");

  // 阶段 2：LLM 筛选
  const systemPrompt = `You are a memory retrieval assistant. Given a list of memory files and a user query, select the most relevant files.
Return ONLY a JSON object: { "selected": ["path1", "path2", ...] }
Select at most ${MAX_RESULTS} files. If none are relevant, return { "selected": [] }.
Do NOT include any other text or explanation.`;

  const userMessage = `## Memory Files\n\n${listing}\n\n## Query\n\n${query}`;

  const response = await client.chat({
    systemPrompt,
    messages: [{ role: "user", content: userMessage }],
    maxTokens: 1024,
    temperature: 0,
  });

  // 解析 LLM 响应
  try {
    const rawContent: unknown = response.content;
    const text =
      typeof rawContent === "string"
        ? rawContent
        : Array.isArray(rawContent)
          ? (rawContent as any[])
              .filter((b: any) => b.type === "text")
              .map((b: any) => b.text)
              .join("")
          : "";

    // 尝试提取 JSON
    const jsonMatch = text.match(/\{[\s\S]*\}/);
    if (!jsonMatch) return [];

    const parsed = JSON.parse(jsonMatch[0]);
    const selected: string[] = Array.isArray(parsed.selected)
      ? parsed.selected
      : [];

    // 验证路径确实在扫描结果中
    const validPaths = new Set(files.map((f) => f.path));
    return selected.filter((p) => validPaths.has(p)).slice(0, MAX_RESULTS);
  } catch {
    return [];
  }
}
