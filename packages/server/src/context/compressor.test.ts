import { describe, expect, it, mock } from "bun:test"
import type { Message } from "@nexora/shared"
import {
  ContextCompressor,
  COMPRESSION_THRESHOLD,
  PROTECT_LAST_N,
  estimateTokens,
  estimateMessagesTokens,
  getModelContextLimit,
  needsCompression,
} from "./compressor.js"

// ---------------------------------------------------------------------------
// Test helpers
// ---------------------------------------------------------------------------

function makeMessage(overrides?: Partial<Message>): Message {
  return {
    id: `msg-${Date.now()}-${Math.random()}`,
    channelId: "test-channel",
    author: { type: "user", name: "user" },
    content: "Test message content",
    messageType: "text",
    mentions: [],
    createdAt: new Date().toISOString(),
    ...overrides,
  }
}

function makeMessages(count: number, contentLength = 100): Message[] {
  return Array.from({ length: count }, (_, i) =>
    makeMessage({
      id: `msg-${i}`,
      content: `Message ${i}: ${"x".repeat(contentLength)}`,
      author: i % 2 === 0 ? { type: "user", name: "user" } : { type: "agent", name: "assistant", displayName: "Assistant" },
    }),
  )
}

// ---------------------------------------------------------------------------
// estimateTokens
// ---------------------------------------------------------------------------

describe("estimateTokens", () => {
  it("estimates 1 token per 4 characters", () => {
    expect(estimateTokens("1234")).toBe(1)
    expect(estimateTokens("12345678")).toBe(2)
  })

  it("rounds up fractional tokens", () => {
    expect(estimateTokens("12345")).toBe(2) // 5/4 = 1.25 → 2
    expect(estimateTokens("123")).toBe(1) // 3/4 = 0.75 → 1
  })

  it("handles empty string", () => {
    expect(estimateTokens("")).toBe(0)
  })
})

// ---------------------------------------------------------------------------
// estimateMessagesTokens
// ---------------------------------------------------------------------------

describe("estimateMessagesTokens", () => {
  it("sums content tokens plus overhead per message", () => {
    const messages = [
      makeMessage({ content: "1234" }), // 1 token content + 10 overhead
      makeMessage({ content: "12345678" }), // 2 tokens content + 10 overhead
    ]
    // (1 + 10) + (2 + 10) = 23
    expect(estimateMessagesTokens(messages)).toBe(23)
  })

  it("returns 0 for empty array", () => {
    expect(estimateMessagesTokens([])).toBe(0)
  })
})

// ---------------------------------------------------------------------------
// getModelContextLimit
// ---------------------------------------------------------------------------

describe("getModelContextLimit", () => {
  it("returns 200k for known Claude models", () => {
    expect(getModelContextLimit("claude-haiku-4-5")).toBe(200_000)
    expect(getModelContextLimit("claude-sonnet-4-5")).toBe(200_000)
    expect(getModelContextLimit("claude-opus-4-5")).toBe(200_000)
  })

  it("returns 100k default for unknown models", () => {
    expect(getModelContextLimit("gpt-4")).toBe(100_000)
    expect(getModelContextLimit("unknown-model")).toBe(100_000)
  })
})

// ---------------------------------------------------------------------------
// needsCompression
// ---------------------------------------------------------------------------

describe("needsCompression", () => {
  it("returns false when under threshold", () => {
    // 100k context, 50% threshold = 50k tokens
    // 1000 chars = 250 tokens, well under threshold
    const messages = makeMessages(10, 100)
    expect(needsCompression(messages, 1000, "claude-sonnet-4-5")).toBe(false)
  })

  it("returns true when over threshold", () => {
    // Create enough messages to exceed 50% of 200k = 100k tokens
    // 100k tokens = 400k chars
    // Each message: ~100 chars content + overhead
    const messages = makeMessages(1000, 400) // 1000 * 400 = 400k chars = 100k tokens
    expect(needsCompression(messages, 1000, "claude-sonnet-4-5")).toBe(true)
  })

  it("respects custom threshold", () => {
    const messages = makeMessages(100, 100)
    // With very low threshold (0.01), should trigger compression
    expect(needsCompression(messages, 1000, "claude-sonnet-4-5", 0.01)).toBe(true)
  })
})

// ---------------------------------------------------------------------------
// ContextCompressor
// ---------------------------------------------------------------------------

describe("ContextCompressor", () => {
  // Mock Anthropic client
  const mockCreate = mock(() =>
    Promise.resolve({
      content: [{ type: "text", text: "Summary of conversation: discussed testing." }],
    }),
  )

  const mockClient = {
    messages: { create: mockCreate },
  } as any

  it("does not compress when under threshold", async () => {
    const compressor = new ContextCompressor({
      client: mockClient,
      model: "claude-sonnet-4-5",
    })

    const messages = makeMessages(5, 50)
    const result = await compressor.compress(messages, 100)

    expect(result.compressed).toBe(false)
    expect(result.messages).toEqual(messages)
    expect(result.summary).toBeUndefined()
  })

  it("does not compress when all messages are protected", async () => {
    const compressor = new ContextCompressor({
      client: mockClient,
      model: "claude-sonnet-4-5",
    })

    // Only 5 messages, PROTECT_LAST_N is 20
    const messages = makeMessages(5, 50)
    const result = await compressor.compress(messages, 100, {
      threshold: 0.0001, // Force threshold trigger
      protectLastN: 20,
    })

    expect(result.compressed).toBe(false)
    expect(result.messages).toEqual(messages)
  })

  it("compresses when over threshold with enough messages", async () => {
    const compressor = new ContextCompressor({
      client: mockClient,
      model: "claude-sonnet-4-5",
    })

    // 50 messages, protect last 10
    const messages = makeMessages(50, 100)
    const result = await compressor.compress(messages, 100, {
      threshold: 0.0001, // Force threshold trigger
      protectLastN: 10,
    })

    expect(result.compressed).toBe(true)
    expect(result.summary).toBeDefined()
    expect(result.messages.length).toBe(11) // 1 summary + 10 protected
    expect(result.messages[0].messageType).toBe("summary")
    expect(result.messages[0].content).toContain("[对话历史摘要]")
    expect(result.stats).toBeDefined()
    expect(result.stats?.originalCount).toBe(50)
    expect(result.stats?.compressedCount).toBe(11)
  })

  it("calls LLM to generate summary", async () => {
    mockCreate.mockClear()

    const compressor = new ContextCompressor({
      client: mockClient,
      model: "claude-sonnet-4-5",
    })

    const messages = makeMessages(30, 100)
    await compressor.compress(messages, 100, {
      threshold: 0.0001,
      protectLastN: 5,
    })

    expect(mockCreate).toHaveBeenCalledTimes(1)
    const callArgs = (mockCreate.mock.calls as any)[0]?.[0]
    expect(callArgs?.model).toBe("claude-sonnet-4-5")
    expect(callArgs?.max_tokens).toBe(1024)
    expect(callArgs?.system).toContain("对话摘要助手")
  })

  it("preserves channelId in summary message", async () => {
    const compressor = new ContextCompressor({
      client: mockClient,
      model: "claude-sonnet-4-5",
    })

    const messages = makeMessages(30, 100).map((m) => ({
      ...m,
      channelId: "my-channel",
    }))

    const result = await compressor.compress(messages, 100, {
      threshold: 0.0001,
      protectLastN: 5,
    })

    expect(result.messages[0].channelId).toBe("my-channel")
  })

  it("uses custom context limit when provided", async () => {
    const compressor = new ContextCompressor({
      client: mockClient,
      model: "claude-sonnet-4-5",
    })

    const messages = makeMessages(10, 100)
    // With very small context limit, should trigger compression
    const result = await compressor.compress(messages, 100, {
      contextLimit: 100, // Very small limit
      protectLastN: 3,
    })

    expect(result.compressed).toBe(true)
  })
})

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

describe("constants", () => {
  it("COMPRESSION_THRESHOLD is 50%", () => {
    expect(COMPRESSION_THRESHOLD).toBe(0.5)
  })

  it("PROTECT_LAST_N is 20", () => {
    expect(PROTECT_LAST_N).toBe(20)
  })
})
