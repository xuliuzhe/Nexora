import type { Message } from "@nexora/shared"
import Anthropic from "@anthropic-ai/sdk"

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

/** Compression threshold: compress when context exceeds this percentage of limit */
export const COMPRESSION_THRESHOLD = 0.5 // 50%

/** Number of recent messages to always preserve (never compress) */
export const PROTECT_LAST_N = 20

/** Rough chars per token estimate (conservative for safety) */
const CHARS_PER_TOKEN = 4

/** Default model context limits (tokens) */
const MODEL_CONTEXT_LIMITS: Record<string, number> = {
  "claude-haiku-4-5": 200_000,
  "claude-sonnet-4-5": 200_000,
  "claude-opus-4-5": 200_000,
  "claude-3-5-sonnet-20241022": 200_000,
  "claude-3-haiku-20240307": 200_000,
  default: 100_000,
}

// ---------------------------------------------------------------------------
// Token Estimation
// ---------------------------------------------------------------------------

/**
 * Rough token estimate from text (4 chars per token average).
 * This is conservative — actual token count may be lower.
 */
export function estimateTokens(text: string): number {
  return Math.ceil(text.length / CHARS_PER_TOKEN)
}

/**
 * Estimate tokens for a list of messages.
 */
export function estimateMessagesTokens(messages: Message[]): number {
  let total = 0
  for (const msg of messages) {
    // Message content
    total += estimateTokens(msg.content)
    // Role/author overhead (~10 tokens per message)
    total += 10
  }
  return total
}

/**
 * Get context limit for a model.
 */
export function getModelContextLimit(model: string): number {
  return MODEL_CONTEXT_LIMITS[model] ?? MODEL_CONTEXT_LIMITS.default
}

// ---------------------------------------------------------------------------
// Compression Result
// ---------------------------------------------------------------------------

export interface CompressionResult {
  /** Whether compression was performed */
  compressed: boolean
  /** Summary of compressed messages (if compressed) */
  summary?: string
  /** Messages after compression (summary + preserved recent) */
  messages: Message[]
  /** Stats about the compression */
  stats?: {
    originalCount: number
    compressedCount: number
    originalTokens: number
    newTokens: number
  }
}

// ---------------------------------------------------------------------------
// ContextCompressor
// ---------------------------------------------------------------------------

export interface ContextCompressorDeps {
  client: Anthropic
  model: string
}

/**
 * Context Compressor - summarizes middle conversation turns when context exceeds threshold.
 *
 * Algorithm:
 * 1. Estimate total context tokens (system prompt + messages)
 * 2. If below threshold, return unchanged
 * 3. Split messages: [to-compress | protected-recent]
 * 4. Call LLM to summarize to-compress portion
 * 5. Return: [summary-message | protected-recent]
 */
export class ContextCompressor {
  private client: Anthropic
  private model: string

  constructor(deps: ContextCompressorDeps) {
    this.client = deps.client
    this.model = deps.model
  }

  /**
   * Check if compression is needed and perform it if so.
   */
  async compress(
    messages: Message[],
    systemPromptTokens: number,
    options?: {
      threshold?: number
      protectLastN?: number
      contextLimit?: number
    },
  ): Promise<CompressionResult> {
    const threshold = options?.threshold ?? COMPRESSION_THRESHOLD
    const protectLastN = options?.protectLastN ?? PROTECT_LAST_N
    const contextLimit = options?.contextLimit ?? getModelContextLimit(this.model)

    const messagesTokens = estimateMessagesTokens(messages)
    const totalTokens = systemPromptTokens + messagesTokens
    const usageRatio = totalTokens / contextLimit

    // Check if compression is needed
    if (usageRatio < threshold) {
      return {
        compressed: false,
        messages,
      }
    }

    console.log(
      `[context-compressor] Compression triggered: ${totalTokens} tokens (${Math.round(usageRatio * 100)}% of ${contextLimit})`,
    )

    // Split messages: [to-compress | protected]
    const protectedCount = Math.min(protectLastN, messages.length)
    const toCompressCount = messages.length - protectedCount

    if (toCompressCount <= 0) {
      // Nothing to compress — all messages are protected
      return {
        compressed: false,
        messages,
      }
    }

    const toCompress = messages.slice(0, toCompressCount)
    const protected_ = messages.slice(toCompressCount)

    // Generate summary
    const summary = await this.generateSummary(toCompress)

    // Create summary message
    const summaryMessage: Message = {
      id: `summary-${Date.now()}`,
      channelId: messages[0]?.channelId ?? "",
      author: { type: "system", name: "system" },
      content: `[对话历史摘要]\n${summary}`,
      messageType: "summary",
      mentions: [],
      createdAt: new Date().toISOString(),
    }

    const newMessages = [summaryMessage, ...protected_]
    const newTokens = systemPromptTokens + estimateMessagesTokens(newMessages)

    console.log(
      `[context-compressor] Compressed ${toCompressCount} messages → summary. ` +
        `Tokens: ${totalTokens} → ${newTokens}`,
    )

    return {
      compressed: true,
      summary,
      messages: newMessages,
      stats: {
        originalCount: messages.length,
        compressedCount: newMessages.length,
        originalTokens: totalTokens,
        newTokens,
      },
    }
  }

  /**
   * Generate a summary of messages using LLM.
   */
  private async generateSummary(messages: Message[]): Promise<string> {
    const conversationText = messages
      .map((m) => {
        const role =
          m.author.type === "agent"
            ? `[${m.author.displayName ?? m.author.name}]`
            : m.author.type === "user"
              ? "[用户]"
              : "[系统]"
        return `${role}: ${m.content}`
      })
      .join("\n\n")

    const response = await this.client.messages.create({
      model: this.model,
      max_tokens: 1024,
      system: `你是一个对话摘要助手。请将以下对话历史压缩成简洁的摘要，保留关键信息：
- 讨论的主题和结论
- 做出的决定和原因
- 重要的技术细节和代码变更
- 未完成的任务或待解决的问题

摘要应该足够详细，让后续阅读者能理解对话的核心内容，但要尽量简洁。`,
      messages: [
        {
          role: "user",
          content: `请摘要以下对话：\n\n${conversationText}`,
        },
      ],
    })

    const text = response.content
      .filter((b): b is Anthropic.TextBlock => b.type === "text")
      .map((b) => b.text)
      .join("\n")

    return text
  }
}

// ---------------------------------------------------------------------------
// Utility: Check if compression is needed (without performing it)
// ---------------------------------------------------------------------------

export function needsCompression(
  messages: Message[],
  systemPromptTokens: number,
  model: string,
  threshold = COMPRESSION_THRESHOLD,
): boolean {
  const contextLimit = getModelContextLimit(model)
  const messagesTokens = estimateMessagesTokens(messages)
  const totalTokens = systemPromptTokens + messagesTokens
  const usageRatio = totalTokens / contextLimit

  return usageRatio >= threshold
}
