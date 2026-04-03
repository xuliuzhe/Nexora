import type { LLMClient } from "../engine/api/types.js";
import { writeMemory } from "./writer.js";

export interface ExtractedMemory {
  filename: string;
  name: string;
  description: string;
  type: "preference" | "knowledge" | "experience";
  content: string;
}

const EXTRACTION_PROMPT = `Analyze the following conversation and extract information worth remembering for future interactions.

For each piece of information, output a JSON object with:
- filename: a short kebab-case filename ending in .md (e.g., "user-prefers-dark-mode.md")
- name: a short human-readable name
- description: a one-sentence description
- type: one of "preference" (user preferences/habits), "knowledge" (facts/domain knowledge), "experience" (lessons learned/patterns)
- content: the actual content to remember (1-3 sentences)

Output a JSON array of such objects. If there is nothing worth remembering, output an empty array [].
Only output valid JSON, no markdown fences or extra text.

Conversation:
`;

/**
 * 从对话历史中提取值得记住的信息。
 * 使用 LLM 分析对话内容，返回结构化的记忆列表。
 */
export async function extractMemories(
  messages: Array<{ role: string; content: string }>,
  client: LLMClient,
): Promise<ExtractedMemory[]> {
  if (messages.length === 0) {
    return [];
  }

  const conversationText = messages
    .map((m) => `${m.role}: ${m.content}`)
    .join("\n");

  const response = await client.chat({
    messages: [
      {
        role: "user",
        content: EXTRACTION_PROMPT + conversationText,
      },
    ],
    temperature: 0,
  });

  try {
    const parsed = JSON.parse(response.content);
    if (!Array.isArray(parsed)) {
      return [];
    }
    // 验证每个元素的结构
    return parsed.filter(
      (item: unknown): item is ExtractedMemory =>
        typeof item === "object" &&
        item !== null &&
        typeof (item as Record<string, unknown>).filename === "string" &&
        typeof (item as Record<string, unknown>).name === "string" &&
        typeof (item as Record<string, unknown>).description === "string" &&
        typeof (item as Record<string, unknown>).type === "string" &&
        ["preference", "knowledge", "experience"].includes(
          (item as Record<string, unknown>).type as string,
        ) &&
        typeof (item as Record<string, unknown>).content === "string",
    );
  } catch {
    return [];
  }
}

/**
 * 将提取的记忆保存到文件。
 * @returns 保存的文件路径列表
 */
export async function saveExtractedMemories(
  memories: ExtractedMemory[],
  memoryDir: string,
  scope: { kind: string; scopeId?: string },
): Promise<string[]> {
  if (memories.length === 0) {
    return [];
  }

  // 根据 scope 确定写入目录
  let targetDir: string;
  switch (scope.kind) {
    case "project":
      targetDir = `${memoryDir}/projects/${scope.scopeId ?? "default"}`;
      break;
    case "workflow":
      targetDir = `${memoryDir}/workflows/${scope.scopeId ?? "default"}`;
      break;
    case "global":
    default:
      targetDir = memoryDir;
      break;
  }

  const savedPaths: string[] = [];
  for (const memory of memories) {
    const meta: Record<string, string> = {
      name: memory.name,
      description: memory.description,
      type: memory.type,
    };
    const path = await writeMemory(
      targetDir,
      memory.filename,
      meta,
      memory.content,
    );
    savedPaths.push(path);
  }

  return savedPaths;
}
