import { describe, test, expect } from "bun:test";
import { createLLMClient } from "./factory";

describe("createLLMClient", () => {
  test("creates an Anthropic client", () => {
    const client = createLLMClient({
      provider: "anthropic",
      apiKey: "test-key",
      model: "claude-3-5-sonnet-20241022",
    });

    expect(client.provider).toBe("anthropic");
    expect(client.model).toBe("claude-3-5-sonnet-20241022");
    expect(typeof client.chat).toBe("function");
  });

  test("creates an OpenAI-compat client", () => {
    const client = createLLMClient({
      provider: "openai-compat",
      apiKey: "test-key",
      baseUrl: "https://api.openai.com/v1",
      model: "gpt-4o",
    });

    expect(client.provider).toBe("openai-compat");
    expect(client.model).toBe("gpt-4o");
    expect(typeof client.chat).toBe("function");
  });

  test("throws on unknown provider", () => {
    expect(() =>
      createLLMClient({
        provider: "unknown" as any,
        apiKey: "test-key",
        model: "some-model",
      })
    ).toThrow("Unknown LLM provider: unknown");
  });
});
