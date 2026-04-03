import { describe, test, expect } from "bun:test";
import { mkdtemp, mkdir, writeFile, rm } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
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

/** 创建一个不存在记忆文件的临时目录，用作 memoryDir */
async function makeTmpMemoryDir(): Promise<string> {
  return mkdtemp(join(tmpdir(), "nexora-test-memory-"));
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

    const memoryDir = await makeTmpMemoryDir();
    const toolRegistry = new ToolRegistry();
    const executor = new AgentExecutor({
      cheapClient,
      expensiveClient,
      toolRegistry,
      memoryDir,
    });

    const agentConfig = makeAgentConfig({ model: "cheap" });
    const messages: Message[] = [{ role: "user", content: "Hi" }];

    const result = await executor.execute(agentConfig, messages);

    expect(result.content).toBe("Hello from cheap!");
    expect(cheapClient.callCount).toBe(1);
    expect(expensiveClient.callCount).toBe(0);
    expect(result.usage.inputTokens).toBe(10);
    expect(result.usage.outputTokens).toBe(5);

    await rm(memoryDir, { recursive: true, force: true });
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

    const memoryDir = await makeTmpMemoryDir();
    const toolRegistry = new ToolRegistry();
    const executor = new AgentExecutor({
      cheapClient,
      expensiveClient,
      toolRegistry,
      memoryDir,
    });

    const agentConfig = makeAgentConfig({ model: "expensive" });
    const messages: Message[] = [{ role: "user", content: "Hi" }];

    const result = await executor.execute(agentConfig, messages);

    expect(result.content).toBe("Hello from expensive!");
    expect(cheapClient.callCount).toBe(0);
    expect(expensiveClient.callCount).toBe(1);
    expect(result.usage.inputTokens).toBe(20);
    expect(result.usage.outputTokens).toBe(15);

    await rm(memoryDir, { recursive: true, force: true });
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

    const memoryDir = await makeTmpMemoryDir();
    const expensiveClient = createMockClient("expensive", []);
    const toolRegistry = new ToolRegistry();
    const executor = new AgentExecutor({
      cheapClient,
      expensiveClient,
      toolRegistry,
      memoryDir,
    });

    const agentConfig = makeAgentConfig({
      systemPrompt: "You are a helpful assistant.",
    });

    await executor.execute(agentConfig, [{ role: "user", content: "Hi" }]);

    expect(capturedSystemPrompt).toBe("You are a helpful assistant.");

    await rm(memoryDir, { recursive: true, force: true });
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

    const memoryDir = await makeTmpMemoryDir();
    const toolRegistry = new ToolRegistry();
    toolRegistry.register(mockTool);

    const executor = new AgentExecutor({
      cheapClient,
      expensiveClient,
      toolRegistry,
      memoryDir,
    });

    const agentConfig = makeAgentConfig({
      tools: ["test-tool", "nonexistent-tool"],
    });

    await executor.execute(agentConfig, [{ role: "user", content: "Hi" }]);

    // Only the registered tool should be passed (nonexistent one is filtered out)
    expect(capturedTools).toBeDefined();
    expect(capturedTools).toHaveLength(1);
    expect((capturedTools![0] as any).name).toBe("test-tool");

    await rm(memoryDir, { recursive: true, force: true });
  });

  // -------------------------------------------------------------------------
  // Memory injection tests
  // -------------------------------------------------------------------------

  test("memoryScope=global injects global MEMORY.md into system prompt", async () => {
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

    const memoryDir = await makeTmpMemoryDir();
    // 在 memoryDir 下创建 MEMORY.md
    await writeFile(join(memoryDir, "MEMORY.md"), "# Global Memory\n- user prefers dark mode");

    const expensiveClient = createMockClient("expensive", []);
    const toolRegistry = new ToolRegistry();
    const executor = new AgentExecutor({
      cheapClient,
      expensiveClient,
      toolRegistry,
      memoryDir,
    });

    const agentConfig = makeAgentConfig({
      memoryScope: "global",
      systemPrompt: "You are a helpful assistant.",
    });

    await executor.execute(agentConfig, [{ role: "user", content: "Hi" }]);

    expect(capturedSystemPrompt).toContain("# Global Memory");
    expect(capturedSystemPrompt).toContain("user prefers dark mode");
    expect(capturedSystemPrompt).toContain("You are a helpful assistant.");
    // 记忆内容应在 systemPrompt 前面
    const memoryIdx = capturedSystemPrompt!.indexOf("# Global Memory");
    const promptIdx = capturedSystemPrompt!.indexOf("You are a helpful assistant.");
    expect(memoryIdx).toBeLessThan(promptIdx);

    await rm(memoryDir, { recursive: true, force: true });
  });

  test("memoryScope=project injects global + project memories", async () => {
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

    const memoryDir = await makeTmpMemoryDir();
    await writeFile(join(memoryDir, "MEMORY.md"), "# Global Memory");
    await mkdir(join(memoryDir, "projects", "my-project"), { recursive: true });
    await writeFile(
      join(memoryDir, "projects", "my-project", "MEMORY.md"),
      "# Project Memory\n- uses TypeScript",
    );

    const expensiveClient = createMockClient("expensive", []);
    const toolRegistry = new ToolRegistry();
    const executor = new AgentExecutor({
      cheapClient,
      expensiveClient,
      toolRegistry,
      memoryDir,
    });

    const agentConfig = makeAgentConfig({
      memoryScope: "project",
      systemPrompt: "Be helpful.",
    });

    await executor.execute(agentConfig, [{ role: "user", content: "Hi" }], {
      project: "my-project",
    });

    expect(capturedSystemPrompt).toContain("# Global Memory");
    expect(capturedSystemPrompt).toContain("# Project Memory");
    expect(capturedSystemPrompt).toContain("uses TypeScript");
    expect(capturedSystemPrompt).toContain("Be helpful.");

    await rm(memoryDir, { recursive: true, force: true });
  });

  test("memoryScope=own injects global + workflow memories (using agent name)", async () => {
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

    const memoryDir = await makeTmpMemoryDir();
    await writeFile(join(memoryDir, "MEMORY.md"), "# Global");
    await mkdir(join(memoryDir, "workflows", "code-agent"), { recursive: true });
    await writeFile(
      join(memoryDir, "workflows", "code-agent", "MEMORY.md"),
      "# Agent Memory\n- always write tests",
    );

    const expensiveClient = createMockClient("expensive", []);
    const toolRegistry = new ToolRegistry();
    const executor = new AgentExecutor({
      cheapClient,
      expensiveClient,
      toolRegistry,
      memoryDir,
    });

    const agentConfig = makeAgentConfig({
      name: "code-agent",
      memoryScope: "own",
      systemPrompt: "Write clean code.",
    });

    await executor.execute(agentConfig, [{ role: "user", content: "Hi" }]);

    expect(capturedSystemPrompt).toContain("# Global");
    expect(capturedSystemPrompt).toContain("# Agent Memory");
    expect(capturedSystemPrompt).toContain("always write tests");
    expect(capturedSystemPrompt).toContain("Write clean code.");

    await rm(memoryDir, { recursive: true, force: true });
  });

  test("no memory files — system prompt unchanged", async () => {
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

    const memoryDir = await makeTmpMemoryDir();
    // 不创建任何记忆文件

    const expensiveClient = createMockClient("expensive", []);
    const toolRegistry = new ToolRegistry();
    const executor = new AgentExecutor({
      cheapClient,
      expensiveClient,
      toolRegistry,
      memoryDir,
    });

    const agentConfig = makeAgentConfig({
      memoryScope: "global",
      systemPrompt: "Just the prompt.",
    });

    await executor.execute(agentConfig, [{ role: "user", content: "Hi" }]);

    expect(capturedSystemPrompt).toBe("Just the prompt.");

    await rm(memoryDir, { recursive: true, force: true });
  });
});
