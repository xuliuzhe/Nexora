import { describe, test, expect } from "bun:test";
import type { AgentConfig, Message } from "@nexora/shared";
import type { QueryResult } from "../../query/types.js";
import { createAgentTool } from "./agentTool.js";

// ---------------------------------------------------------------------------
// Helpers: mock AgentRegistry & AgentExecutor
// ---------------------------------------------------------------------------

function mockAgentConfig(overrides?: Partial<AgentConfig>): AgentConfig {
  return {
    name: "test-agent",
    description: "A test agent",
    model: "cheap",
    autoUpgrade: false,
    tools: [],
    memoryScope: "global",
    systemPrompt: "You are a test agent.",
    maxToolRounds: 20,
    maxDepth: 5,
    ...overrides,
  };
}

function createMockRegistry(agents: AgentConfig[] = []) {
  const agentMap = new Map(agents.map((a) => [a.name, a]));
  return {
    register(config: AgentConfig) {
      agentMap.set(config.name, config);
    },
    get(name: string) {
      return agentMap.get(name);
    },
    list() {
      return Array.from(agentMap.values());
    },
    has(name: string) {
      return agentMap.has(name);
    },
  };
}

function createMockExecutor(
  impl?: (config: AgentConfig, messages: Message[]) => Promise<QueryResult>,
) {
  const defaultImpl = async (): Promise<QueryResult> => ({
    content: "子 Agent 执行完毕",
    messages: [],
    toolResults: [],
    usage: { inputTokens: 100, outputTokens: 50 },
  });

  return {
    execute: impl ?? defaultImpl,
  };
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe("createAgentTool", () => {
  test("successfully invokes a sub-agent and returns its output", async () => {
    const agent = mockAgentConfig({ name: "code-assistant" });
    const registry = createMockRegistry([agent]);
    const executor = createMockExecutor(async () => ({
      content: "代码已生成完毕",
      messages: [],
      toolResults: [],
      usage: { inputTokens: 200, outputTokens: 100 },
    }));

    const tool = createAgentTool({
      agentRegistry: registry as any,
      agentExecutor: executor as any,
    });

    const result = await tool.call({
      agent: "code-assistant",
      task: "写一个 hello world 函数",
    });

    expect(result.success).toBe(true);
    expect(result.output).toBe("代码已生成完毕");
  });

  test("passes task and context to sub-agent messages", async () => {
    const agent = mockAgentConfig({ name: "code-assistant" });
    const registry = createMockRegistry([agent]);

    let capturedMessages: Message[] = [];
    const executor = createMockExecutor(async (_config, messages) => {
      capturedMessages = messages;
      return {
        content: "done",
        messages: [],
        toolResults: [],
        usage: { inputTokens: 0, outputTokens: 0 },
      };
    });

    const tool = createAgentTool({
      agentRegistry: registry as any,
      agentExecutor: executor as any,
    });

    await tool.call({
      agent: "code-assistant",
      task: "写一个函数",
      context: "使用 TypeScript",
    });

    expect(capturedMessages).toHaveLength(1);
    expect(capturedMessages[0].role).toBe("user");
    expect(capturedMessages[0].content).toContain("写一个函数");
    expect(capturedMessages[0].content).toContain("使用 TypeScript");
  });

  test("returns error when agent is not found", async () => {
    const registry = createMockRegistry([
      mockAgentConfig({ name: "existing-agent" }),
    ]);
    const executor = createMockExecutor();

    const tool = createAgentTool({
      agentRegistry: registry as any,
      agentExecutor: executor as any,
    });

    const result = await tool.call({
      agent: "non-existent-agent",
      task: "do something",
    });

    expect(result.success).toBe(false);
    expect(result.error).toContain("non-existent-agent");
    expect(result.error).toContain("未找到");
    expect(result.error).toContain("existing-agent");
  });

  test("returns error when max depth is exceeded", async () => {
    const agent = mockAgentConfig({ name: "code-assistant" });
    const registry = createMockRegistry([agent]);
    const executor = createMockExecutor();

    const tool = createAgentTool({
      agentRegistry: registry as any,
      agentExecutor: executor as any,
      currentDepth: 3,
      maxDepth: 3,
    });

    const result = await tool.call({
      agent: "code-assistant",
      task: "do something",
    });

    expect(result.success).toBe(false);
    expect(result.error).toContain("最大 Agent 嵌套深度");
    expect(result.error).toContain("3");
  });

  test("allows execution when currentDepth < maxDepth", async () => {
    const agent = mockAgentConfig({ name: "code-assistant" });
    const registry = createMockRegistry([agent]);
    const executor = createMockExecutor();

    const tool = createAgentTool({
      agentRegistry: registry as any,
      agentExecutor: executor as any,
      currentDepth: 2,
      maxDepth: 3,
    });

    const result = await tool.call({
      agent: "code-assistant",
      task: "do something",
    });

    expect(result.success).toBe(true);
  });

  test("returns error when executor throws", async () => {
    const agent = mockAgentConfig({ name: "code-assistant" });
    const registry = createMockRegistry([agent]);
    const executor = createMockExecutor(async () => {
      throw new Error("LLM API 不可用");
    });

    const tool = createAgentTool({
      agentRegistry: registry as any,
      agentExecutor: executor as any,
    });

    const result = await tool.call({
      agent: "code-assistant",
      task: "do something",
    });

    expect(result.success).toBe(false);
    expect(result.error).toBe("LLM API 不可用");
  });

  test("isConcurrencySafe is true", () => {
    const registry = createMockRegistry();
    const executor = createMockExecutor();

    const tool = createAgentTool({
      agentRegistry: registry as any,
      agentExecutor: executor as any,
    });

    expect(tool.isConcurrencySafe).toBe(true);
  });

  test("dangerLevel is normal", () => {
    const registry = createMockRegistry();
    const executor = createMockExecutor();

    const tool = createAgentTool({
      agentRegistry: registry as any,
      agentExecutor: executor as any,
    });

    expect(tool.dangerLevel).toBe("normal");
  });

  test("toJSON returns valid schema", () => {
    const registry = createMockRegistry();
    const executor = createMockExecutor();

    const tool = createAgentTool({
      agentRegistry: registry as any,
      agentExecutor: executor as any,
    });

    const json = tool.toJSON();
    expect(json.name).toBe("agent");
    expect(json.description).toBeDefined();
    expect(json.input_schema).toBeDefined();
    expect(json.input_schema.type).toBe("object");
    expect((json.input_schema as any).properties?.agent).toBeDefined();
    expect((json.input_schema as any).properties?.task).toBeDefined();
    expect((json.input_schema as any).properties?.context).toBeDefined();
  });

  test("defaults maxDepth to 5 when not provided", async () => {
    const agent = mockAgentConfig({ name: "code-assistant" });
    const registry = createMockRegistry([agent]);
    const executor = createMockExecutor();

    // currentDepth=5 should be blocked by default maxDepth=5
    const tool = createAgentTool({
      agentRegistry: registry as any,
      agentExecutor: executor as any,
      currentDepth: 5,
    });

    const result = await tool.call({
      agent: "code-assistant",
      task: "do something",
    });

    expect(result.success).toBe(false);
    expect(result.error).toContain("5");
  });
});
