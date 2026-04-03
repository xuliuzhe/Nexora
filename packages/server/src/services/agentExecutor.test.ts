import { describe, test, expect } from "bun:test";
import type { LLMResponse, Message, AgentConfig } from "@nexora/shared";
import type { LLMClient } from "../engine/api/types.js";
import { ToolRegistry } from "../engine/tools/registry.js";
import { AgentExecutor } from "./agentExecutor.js";

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function createMockClient(
  label: string,
  responses: LLMResponse[],
): LLMClient & { callCount: number } {
  let callIndex = 0;
  const client = {
    provider: `mock-${label}`,
    model: `mock-${label}-model`,
    callCount: 0,
    async chat(): Promise<LLMResponse> {
      client.callCount++;
      return responses[callIndex++] ?? responses[responses.length - 1];
    },
  };
  return client;
}

function makeAgentConfig(overrides: Partial<AgentConfig> = {}): AgentConfig {
  return {
    name: "test-agent",
    description: "A test agent",
    model: "cheap",
    autoUpgrade: false,
    tools: [],
    memoryScope: "global",
    maxToolRounds: 20,
    maxDepth: 5,
    ...overrides,
  };
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe("AgentExecutor", () => {
  test("simple conversation without tools — uses cheap client", async () => {
    const cheapClient = createMockClient("cheap", [
      {
        content: "Hello from cheap!",
        usage: { inputTokens: 10, outputTokens: 5 },
        model: "cheap-model",
        finishReason: "end_turn",
      },
    ]);
    const expensiveClient = createMockClient("expensive", [
      {
        content: "Hello from expensive!",
        usage: { inputTokens: 10, outputTokens: 5 },
        model: "expensive-model",
        finishReason: "end_turn",
      },
    ]);

    const toolRegistry = new ToolRegistry();
    const executor = new AgentExecutor({
      cheapClient,
      expensiveClient,
      toolRegistry,
    });

    const agentConfig = makeAgentConfig({ model: "cheap" });
    const messages: Message[] = [{ role: "user", content: "Hi" }];

    const result = await executor.execute(agentConfig, messages);

    expect(result.content).toBe("Hello from cheap!");
    expect(cheapClient.callCount).toBe(1);
    expect(expensiveClient.callCount).toBe(0);
    expect(result.usage.inputTokens).toBe(10);
    expect(result.usage.outputTokens).toBe(5);
  });

  test("uses expensive client when agentConfig.model is expensive", async () => {
    const cheapClient = createMockClient("cheap", [
      {
        content: "Hello from cheap!",
        usage: { inputTokens: 10, outputTokens: 5 },
        model: "cheap-model",
        finishReason: "end_turn",
      },
    ]);
    const expensiveClient = createMockClient("expensive", [
      {
        content: "Hello from expensive!",
        usage: { inputTokens: 20, outputTokens: 15 },
        model: "expensive-model",
        finishReason: "end_turn",
      },
    ]);

    const toolRegistry = new ToolRegistry();
    const executor = new AgentExecutor({
      cheapClient,
      expensiveClient,
      toolRegistry,
    });

    const agentConfig = makeAgentConfig({ model: "expensive" });
    const messages: Message[] = [{ role: "user", content: "Hi" }];

    const result = await executor.execute(agentConfig, messages);

    expect(result.content).toBe("Hello from expensive!");
    expect(cheapClient.callCount).toBe(0);
    expect(expensiveClient.callCount).toBe(1);
    expect(result.usage.inputTokens).toBe(20);
    expect(result.usage.outputTokens).toBe(15);
  });

  test("passes system prompt from agent config to query engine", async () => {
    let capturedSystemPrompt: string | undefined;

    const cheapClient: LLMClient = {
      provider: "mock",
      model: "mock-model",
      async chat(params): Promise<LLMResponse> {
        capturedSystemPrompt = params.systemPrompt;
        return {
          content: "OK",
          usage: { inputTokens: 5, outputTokens: 3 },
          model: "mock-model",
          finishReason: "end_turn",
        };
      },
    };

    const expensiveClient = createMockClient("expensive", []);
    const toolRegistry = new ToolRegistry();
    const executor = new AgentExecutor({
      cheapClient,
      expensiveClient,
      toolRegistry,
    });

    const agentConfig = makeAgentConfig({
      systemPrompt: "You are a helpful assistant.",
    });

    await executor.execute(agentConfig, [{ role: "user", content: "Hi" }]);

    expect(capturedSystemPrompt).toBe("You are a helpful assistant.");
  });

  test("resolves tools from registry by name", async () => {
    let capturedTools: unknown[] | undefined;

    const cheapClient: LLMClient = {
      provider: "mock",
      model: "mock-model",
      async chat(params): Promise<LLMResponse> {
        capturedTools = params.tools;
        return {
          content: "Done",
          usage: { inputTokens: 5, outputTokens: 3 },
          model: "mock-model",
          finishReason: "end_turn",
        };
      },
    };

    const expensiveClient = createMockClient("expensive", []);

    // Register a mock tool in the registry
    const { buildTool } = await import("../engine/tools/buildTool.js");
    const { z } = await import("zod");

    const mockTool = buildTool({
      name: "test-tool",
      description: "A test tool",
      inputSchema: z.object({ input: z.string() }),
      call: async () => ({ success: true, output: "done" }),
    });

    const toolRegistry = new ToolRegistry();
    toolRegistry.register(mockTool);

    const executor = new AgentExecutor({
      cheapClient,
      expensiveClient,
      toolRegistry,
    });

    const agentConfig = makeAgentConfig({
      tools: ["test-tool", "nonexistent-tool"],
    });

    await executor.execute(agentConfig, [{ role: "user", content: "Hi" }]);

    // Only the registered tool should be passed (nonexistent one is filtered out)
    expect(capturedTools).toBeDefined();
    expect(capturedTools).toHaveLength(1);
    expect((capturedTools![0] as any).name).toBe("test-tool");
  });
});
