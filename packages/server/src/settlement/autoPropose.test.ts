import { describe, test, expect } from "bun:test";
import type { LLMResponse } from "@nexora/shared";
import type { LLMClient } from "../engine/api/types.js";
import { analyzeForSettlement } from "./autoPropose.js";
import type { SettlementContext } from "./autoPropose.js";

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function createMockClient(responseContent: string): LLMClient {
  return {
    provider: "mock",
    model: "mock-model",
    async chat(): Promise<LLMResponse> {
      return {
        content: responseContent,
        usage: { inputTokens: 200, outputTokens: 100 },
        model: "mock-model",
        finishReason: "end_turn",
      };
    },
  };
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe("analyzeForSettlement", () => {
  test("returns proposal when LLM identifies a reusable pattern", async () => {
    const mockProposal = JSON.stringify({
      type: "workflow",
      title: "Deploy to Staging",
      description:
        "Automates the deployment process: build, test, then deploy to staging environment.",
      content: {
        steps: [
          { name: "build", command: "bun run build" },
          { name: "test", command: "bun test" },
          { name: "deploy", command: "bun run deploy:staging" },
        ],
      },
    });

    const client = createMockClient(mockProposal);

    const context: SettlementContext = {
      agentName: "dev-agent",
      messages: [
        { role: "user", content: "Deploy the app to staging" },
        { role: "assistant", content: "I'll run the deployment steps." },
      ],
      toolResults: [
        { toolName: "bash", output: "Build succeeded" },
        { toolName: "bash", output: "All 42 tests passed" },
        { toolName: "bash", output: "Deployed to staging successfully" },
      ],
      traceId: "trace-123",
    };

    const result = await analyzeForSettlement(context, client);

    expect(result).not.toBeNull();
    expect(result!.shouldPropose).toBe(true);
    expect(result!.proposal).toBeDefined();
    expect(result!.proposal!.type).toBe("workflow");
    expect(result!.proposal!.title).toBe("Deploy to Staging");
    expect(result!.proposal!.sourceTraceId).toBe("trace-123");
    expect(result!.proposal!.content).toBeDefined();
  });

  test("returns null for simple conversation without tool use", async () => {
    const client = createMockClient("null");

    const context: SettlementContext = {
      agentName: "chat-agent",
      messages: [
        { role: "user", content: "What is TypeScript?" },
        {
          role: "assistant",
          content: "TypeScript is a typed superset of JavaScript.",
        },
      ],
      toolResults: [],
    };

    const result = await analyzeForSettlement(context, client);
    expect(result).toBeNull();
  });

  test("returns null when LLM determines nothing worth codifying", async () => {
    const client = createMockClient("null");

    const context: SettlementContext = {
      agentName: "dev-agent",
      messages: [
        { role: "user", content: "Read this file" },
        { role: "assistant", content: "Here is the file content." },
      ],
      toolResults: [{ toolName: "file_read", output: "file content here" }],
    };

    const result = await analyzeForSettlement(context, client);
    expect(result).toBeNull();
  });

  test("returns script type proposal", async () => {
    const mockProposal = JSON.stringify({
      type: "script",
      title: "Database Migration Script",
      description: "Runs database migrations in order with rollback support.",
      content: {
        script: "bun run migrate && bun run seed",
      },
    });

    const client = createMockClient(mockProposal);

    const context: SettlementContext = {
      agentName: "db-agent",
      messages: [
        { role: "user", content: "Run all migrations" },
        { role: "assistant", content: "Running migrations..." },
      ],
      toolResults: [
        { toolName: "bash", output: "Migration v1 applied" },
        { toolName: "bash", output: "Migration v2 applied" },
        { toolName: "bash", output: "Seed data inserted" },
      ],
    };

    const result = await analyzeForSettlement(context, client);

    expect(result).not.toBeNull();
    expect(result!.shouldPropose).toBe(true);
    expect(result!.proposal!.type).toBe("script");
    expect(result!.proposal!.title).toBe("Database Migration Script");
  });

  test("handles malformed LLM response gracefully", async () => {
    const client = createMockClient("not valid json {{{}}}");

    const context: SettlementContext = {
      agentName: "agent",
      messages: [{ role: "user", content: "Do something" }],
      toolResults: [{ toolName: "bash", output: "done" }],
    };

    const result = await analyzeForSettlement(context, client);
    expect(result).toBeNull();
  });

  test("handles LLM response with missing required fields", async () => {
    const client = createMockClient(
      JSON.stringify({ type: "workflow" }), // missing title and description
    );

    const context: SettlementContext = {
      agentName: "agent",
      messages: [{ role: "user", content: "Do something" }],
      toolResults: [{ toolName: "bash", output: "done" }],
    };

    const result = await analyzeForSettlement(context, client);
    expect(result).toBeNull();
  });

  test("preserves traceId in proposal", async () => {
    const mockProposal = JSON.stringify({
      type: "workflow",
      title: "Test Workflow",
      description: "A test workflow",
      content: { steps: [] },
    });

    const client = createMockClient(mockProposal);

    const context: SettlementContext = {
      agentName: "agent",
      messages: [{ role: "user", content: "Do something" }],
      toolResults: [{ toolName: "bash", output: "done" }],
      traceId: "my-trace-id",
    };

    const result = await analyzeForSettlement(context, client);

    expect(result).not.toBeNull();
    expect(result!.proposal!.sourceTraceId).toBe("my-trace-id");
  });
});
