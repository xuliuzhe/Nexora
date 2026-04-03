import { describe, test, expect } from "bun:test";
import { z } from "zod";
import type { LLMResponse, Message } from "@nexora/shared";
import type { LLMClient } from "../api/types.js";
import type { Tool, ToolResult } from "../tools/types.js";
import { buildTool } from "../tools/buildTool.js";
import { queryEngine } from "./queryEngine.js";
import type { QueryEngineConfig } from "./types.js";

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function createMockClient(responses: LLMResponse[]): LLMClient {
  let callIndex = 0;
  return {
    provider: "mock",
    model: "mock-model",
    async chat(): Promise<LLMResponse> {
      return responses[callIndex++] ?? responses[responses.length - 1];
    },
  };
}

function echoTool(): Tool {
  return buildTool({
    name: "echo",
    description: "Echoes input back",
    inputSchema: z.object({ message: z.string() }),
    call: async (input) => ({ success: true, output: `echo: ${input.message}` }),
  });
}

function failTool(): Tool {
  return buildTool({
    name: "fail",
    description: "Always fails",
    inputSchema: z.object({}),
    call: async () => ({ success: false, output: "", error: "intentional failure" }),
  });
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe("queryEngine", () => {
  test("simple text response without tool calls", async () => {
    const client = createMockClient([
      {
        content: "Hello!",
        usage: { inputTokens: 10, outputTokens: 5 },
        model: "mock-model",
        finishReason: "end_turn",
      },
    ]);

    const result = await queryEngine(
      { client, tools: [], systemPrompt: "You are helpful." },
      [{ role: "user", content: "Hi" }],
    );

    expect(result.content).toBe("Hello!");
    expect(result.toolResults).toHaveLength(0);
    expect(result.usage.inputTokens).toBe(10);
    expect(result.usage.outputTokens).toBe(5);
    // messages: original user + assistant reply
    expect(result.messages).toHaveLength(2);
    expect(result.messages[0].role).toBe("user");
    expect(result.messages[1].role).toBe("assistant");
  });

  test("tool call loop — LLM calls tool then gives final answer", async () => {
    const tool = echoTool();

    const client = createMockClient([
      // Round 1: LLM asks to call echo
      {
        content: "",
        toolCalls: [{ id: "tc-1", name: "echo", input: { message: "world" } }],
        usage: { inputTokens: 20, outputTokens: 10 },
        model: "mock-model",
        finishReason: "tool_use",
      },
      // Round 2: LLM gives final answer after seeing tool result
      {
        content: "The echo said: echo: world",
        usage: { inputTokens: 30, outputTokens: 15 },
        model: "mock-model",
        finishReason: "end_turn",
      },
    ]);

    const toolCallNames: string[] = [];
    const toolResultNames: string[] = [];

    const result = await queryEngine(
      {
        client,
        tools: [tool],
        systemPrompt: "Use tools.",
        onToolCall: (name) => toolCallNames.push(name),
        onToolResult: (name) => toolResultNames.push(name),
      },
      [{ role: "user", content: "Echo world" }],
    );

    expect(result.content).toBe("The echo said: echo: world");
    expect(result.toolResults).toHaveLength(1);
    expect(result.toolResults[0].success).toBe(true);
    expect(result.toolResults[0].output).toBe("echo: world");

    // Callbacks fired
    expect(toolCallNames).toEqual(["echo"]);
    expect(toolResultNames).toEqual(["echo"]);

    // Token usage accumulated
    expect(result.usage.inputTokens).toBe(50);
    expect(result.usage.outputTokens).toBe(25);

    // Messages structure: user, assistant(toolCalls), tool, assistant(final)
    expect(result.messages).toHaveLength(4);
    expect(result.messages[0].role).toBe("user");
    expect(result.messages[1].role).toBe("assistant");
    expect(result.messages[1].toolCalls).toBeDefined();
    expect(result.messages[1].toolCalls![0].name).toBe("echo");
    expect(result.messages[2].role).toBe("tool");
    expect(result.messages[2].toolCallId).toBe("tc-1");
    expect(result.messages[3].role).toBe("assistant");
  });

  test("max tool rounds limit — stops after maxToolRounds", async () => {
    const tool = echoTool();

    // LLM always requests a tool call
    const infiniteToolCallResponse: LLMResponse = {
      content: "",
      toolCalls: [{ id: "tc-loop", name: "echo", input: { message: "loop" } }],
      usage: { inputTokens: 10, outputTokens: 5 },
      model: "mock-model",
      finishReason: "tool_use",
    };

    const client = createMockClient([infiniteToolCallResponse]);

    const result = await queryEngine(
      { client, tools: [tool], systemPrompt: "Loop test.", maxToolRounds: 3 },
      [{ role: "user", content: "Keep looping" }],
    );

    // Should contain warning about hitting limit
    expect(result.content).toContain("3");
    expect(result.toolResults).toHaveLength(3); // 3 rounds of tool execution
  });

  test("unknown tool name — returns error result without crashing", async () => {
    const client = createMockClient([
      {
        content: "",
        toolCalls: [{ id: "tc-unknown", name: "nonexistent", input: {} }],
        usage: { inputTokens: 10, outputTokens: 5 },
        model: "mock-model",
        finishReason: "tool_use",
      },
      {
        content: "Sorry, I tried a tool that does not exist.",
        usage: { inputTokens: 15, outputTokens: 10 },
        model: "mock-model",
        finishReason: "end_turn",
      },
    ]);

    const result = await queryEngine(
      { client, tools: [], systemPrompt: "Test.", maxToolRounds: 5 },
      [{ role: "user", content: "Call unknown tool" }],
    );

    expect(result.content).toBe("Sorry, I tried a tool that does not exist.");
    expect(result.toolResults).toHaveLength(1);
    expect(result.toolResults[0].success).toBe(false);
    expect(result.toolResults[0].error).toContain("Unknown tool");

    // Tool message should contain error info
    const toolMsg = result.messages.find((m) => m.role === "tool");
    expect(toolMsg).toBeDefined();
    expect(toolMsg!.content).toContain("Error");
    expect(toolMsg!.toolCallId).toBe("tc-unknown");
  });

  test("schema validation failure — returns error result", async () => {
    const tool = echoTool(); // expects { message: string }

    const client = createMockClient([
      {
        content: "",
        toolCalls: [{ id: "tc-bad", name: "echo", input: { message: 123 } }],
        usage: { inputTokens: 10, outputTokens: 5 },
        model: "mock-model",
        finishReason: "tool_use",
      },
      {
        content: "The input was invalid.",
        usage: { inputTokens: 15, outputTokens: 10 },
        model: "mock-model",
        finishReason: "end_turn",
      },
    ]);

    const result = await queryEngine(
      { client, tools: [tool], systemPrompt: "Test." },
      [{ role: "user", content: "Bad input" }],
    );

    expect(result.content).toBe("The input was invalid.");
    expect(result.toolResults).toHaveLength(1);
    expect(result.toolResults[0].success).toBe(false);
    expect(result.toolResults[0].error).toBeDefined();
  });

  test("tool that returns failure — result captured correctly", async () => {
    const tool = failTool();

    const client = createMockClient([
      {
        content: "",
        toolCalls: [{ id: "tc-fail", name: "fail", input: {} }],
        usage: { inputTokens: 10, outputTokens: 5 },
        model: "mock-model",
        finishReason: "tool_use",
      },
      {
        content: "The tool failed.",
        usage: { inputTokens: 15, outputTokens: 10 },
        model: "mock-model",
        finishReason: "end_turn",
      },
    ]);

    const result = await queryEngine(
      { client, tools: [tool], systemPrompt: "Test." },
      [{ role: "user", content: "Fail please" }],
    );

    expect(result.content).toBe("The tool failed.");
    expect(result.toolResults).toHaveLength(1);
    expect(result.toolResults[0].success).toBe(false);
    expect(result.toolResults[0].error).toBe("intentional failure");

    // Tool message should include the error
    const toolMsg = result.messages.find((m) => m.role === "tool");
    expect(toolMsg!.content).toContain("Error");
  });
});
