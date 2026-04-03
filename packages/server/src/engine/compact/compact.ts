import type { Message } from "@nexora/shared";
import type { LLMClient } from "../api/types.js";

/**
 * 检查消息列表是否需要压缩。
 * 简单估算：每个字符约 0.7 token（中文约 1 token/字）。
 */
export function shouldCompact(
  messages: Message[],
  maxTokenEstimate: number = 50000,
): boolean {
  const totalChars = messages.reduce((sum, m) => sum + m.content.length, 0);
  const estimatedTokens = totalChars * 0.7;
  return estimatedTokens > maxTokenEstimate;
}

/**
 * 压缩消息历史。
 *
 * 策略：保留最近 10 条消息原文，将之前的消息让 LLM 总结为一条 system 消息。
 */
export async function compactMessages(
  messages: Message[],
  client: LLMClient,
): Promise<Message[]> {
  if (messages.length <= 10) return messages;

  const oldMessages = messages.slice(0, -10);
  const recentMessages = messages.slice(-10);

  // 让 LLM 总结旧消息
  const summaryResponse = await client.chat({
    messages: [
      {
        role: "user",
        content: `请用中文总结以下对话历史的关键信息（200字以内）：\n\n${oldMessages.map((m) => `${m.role}: ${m.content}`).join("\n")}`,
      },
    ],
    systemPrompt: "你是一个对话摘要助手。只输出摘要，不要其他内容。",
    maxTokens: 500,
  });

  const summaryMessage: Message = {
    role: "system",
    content: `[对话历史摘要] ${summaryResponse.content}`,
  };

  return [summaryMessage, ...recentMessages];
}
