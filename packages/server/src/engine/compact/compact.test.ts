import { describe, it, expect } from "bun:test";
import type { Message, LLMResponse } from "@nexora/shared";
import type { LLMClient } from "../api/types.js";
import { shouldCompact, compactMessages } from "./compact.js";

/* ---------- helpers ---------- */

function makeMessage(content: string, role: Message["role"] = "user"): Message {
  return { role, content };
}

function makeMockClient(summaryText: string = "这是摘要"): LLMClient {
  return {
    provider: "mock",
    model: "mock-model",
    async chat(): Promise<LLMResponse> {
      return {
        content: summaryText,
        usage: { inputTokens: 10, outputTokens: 10 },
        model: "mock-model",
        finishReason: "end_turn",
      };
    },
  };
}

/* ---------- shouldCompact ---------- */

describe("shouldCompact", () => {
  it("should return false for short messages", () => {
    const msgs = [makeMessage("hello"), makeMessage("world")];
    expect(shouldCompact(msgs)).toBe(false);
  });

  it("should return true for very long messages", () => {
    // 80000 chars * 0.7 = 56000 tokens > 50000
    const longContent = "x".repeat(80000);
    const msgs = [makeMessage(longContent)];
    expect(shouldCompact(msgs)).toBe(true);
  });

  it("should respect custom maxTokenEstimate", () => {
    // 100 chars * 0.7 = 70 tokens
    const msgs = [makeMessage("a".repeat(100))];
    expect(shouldCompact(msgs, 50)).toBe(true);
    expect(shouldCompact(msgs, 100)).toBe(false);
  });
});

/* ---------- compactMessages ---------- */

describe("compactMessages", () => {
  it("should return messages as-is when <= 10", async () => {
    const msgs = Array.from({ length: 10 }, (_, i) =>
      makeMessage(`msg-${i}`),
    );
    const client = makeMockClient();
    const result = await compactMessages(msgs, client);
    expect(result).toBe(msgs); // same reference
  });

  it("should return messages as-is when < 10", async () => {
    const msgs = [makeMessage("one"), makeMessage("two")];
    const client = makeMockClient();
    const result = await compactMessages(msgs, client);
    expect(result).toBe(msgs);
  });

  it("should compact old messages and keep recent 10", async () => {
    const msgs = Array.from({ length: 15 }, (_, i) =>
      makeMessage(`msg-${i}`),
    );
    const client = makeMockClient("摘要内容");
    const result = await compactMessages(msgs, client);

    // 1 summary + 10 recent = 11
    expect(result).toHaveLength(11);
    expect(result[0].role).toBe("system");
    expect(result[0].content).toContain("[对话历史摘要]");
    expect(result[0].content).toContain("摘要内容");

    // Recent 10 should be the last 10 of original
    for (let i = 0; i < 10; i++) {
      expect(result[i + 1].content).toBe(`msg-${i + 5}`);
    }
  });
});
