import { describe, test, expect, beforeEach, afterEach } from "bun:test";
import { mkdtemp, rm, readdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { readJsonl } from "../storage/jsonl";
import { AgentTraceWriter } from "./agentTraceWriter";

describe("AgentTraceWriter", () => {
  let dir: string;
  let writer: AgentTraceWriter;

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), "nexora-agent-trace-test-"));
    writer = new AgentTraceWriter(dir);
  });

  afterEach(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  test("startTrace 写入 _meta 行并返回 traceId", async () => {
    const traceId = await writer.startTrace("test-agent", "conv-123");

    expect(traceId).toBeTruthy();
    expect(typeof traceId).toBe("string");

    const filePath = join(dir, `agent-${traceId}.jsonl`);
    const lines = await readJsonl<any>(filePath);
    expect(lines).toHaveLength(1);
    expect(lines[0]._type).toBe("_meta");
    expect(lines[0].id).toBe(traceId);
    expect(lines[0].type).toBe("agent");
    expect(lines[0].agentName).toBe("test-agent");
    expect(lines[0].conversationId).toBe("conv-123");
    expect(lines[0].startedAt).toBeTruthy();
  });

  test("startTrace 不传 conversationId 时写入 null", async () => {
    const traceId = await writer.startTrace("solo-agent");

    const filePath = join(dir, `agent-${traceId}.jsonl`);
    const lines = await readJsonl<any>(filePath);
    expect(lines[0].conversationId).toBeNull();
  });

  test("writeToolSpan 写入工具调用 span", async () => {
    const traceId = await writer.startTrace("tool-agent");
    await writer.writeToolSpan(traceId, {
      toolName: "bash",
      input: { command: "ls" },
      output: "file1.txt\nfile2.txt",
      durationMs: 150,
    });

    const filePath = join(dir, `agent-${traceId}.jsonl`);
    const lines = await readJsonl<any>(filePath);
    expect(lines).toHaveLength(2);

    const span = lines[1];
    expect(span._type).toBe("span");
    expect(span.spanType).toBe("tool_call");
    expect(span.toolName).toBe("bash");
    expect(span.input).toEqual({ command: "ls" });
    expect(span.output).toBe("file1.txt\nfile2.txt");
    expect(span.durationMs).toBe(150);
    expect(span.timestamp).toBeTruthy();
  });

  test("writeLLMSpan 写入 LLM 调用 span", async () => {
    const traceId = await writer.startTrace("llm-agent");
    await writer.writeLLMSpan(traceId, {
      model: "claude-3-5-sonnet",
      inputTokens: 1000,
      outputTokens: 500,
      durationMs: 2000,
    });

    const filePath = join(dir, `agent-${traceId}.jsonl`);
    const lines = await readJsonl<any>(filePath);
    expect(lines).toHaveLength(2);

    const span = lines[1];
    expect(span._type).toBe("span");
    expect(span.spanType).toBe("llm_call");
    expect(span.model).toBe("claude-3-5-sonnet");
    expect(span.inputTokens).toBe(1000);
    expect(span.outputTokens).toBe(500);
    expect(span.durationMs).toBe(2000);
  });

  test("endTrace 写入 _done 行", async () => {
    const traceId = await writer.startTrace("end-agent");
    await writer.endTrace(traceId, "success", 1500, 0.025);

    const filePath = join(dir, `agent-${traceId}.jsonl`);
    const lines = await readJsonl<any>(filePath);
    expect(lines).toHaveLength(2);

    const done = lines[1];
    expect(done._type).toBe("_done");
    expect(done.id).toBe(traceId);
    expect(done.status).toBe("success");
    expect(done.totalTokens).toBe(1500);
    expect(done.totalCost).toBe(0.025);
    expect(done.finishedAt).toBeTruthy();
  });

  test("完整 trace：start + tool span + llm span + end", async () => {
    const traceId = await writer.startTrace("full-agent", "conv-456");

    await writer.writeLLMSpan(traceId, {
      model: "claude-3-5-sonnet",
      inputTokens: 800,
      outputTokens: 200,
      durationMs: 1500,
    });

    await writer.writeToolSpan(traceId, {
      toolName: "file_read",
      input: { path: "/tmp/test.txt" },
      output: "hello world",
      durationMs: 50,
    });

    await writer.writeLLMSpan(traceId, {
      model: "claude-3-5-sonnet",
      inputTokens: 1200,
      outputTokens: 300,
      durationMs: 2000,
    });

    await writer.endTrace(traceId, "success", 2500, 0.04);

    const filePath = join(dir, `agent-${traceId}.jsonl`);
    const lines = await readJsonl<any>(filePath);
    expect(lines).toHaveLength(5);

    // 验证顺序：_meta, llm_call, tool_call, llm_call, _done
    expect(lines[0]._type).toBe("_meta");
    expect(lines[0].agentName).toBe("full-agent");
    expect(lines[0].conversationId).toBe("conv-456");

    expect(lines[1]._type).toBe("span");
    expect(lines[1].spanType).toBe("llm_call");

    expect(lines[2]._type).toBe("span");
    expect(lines[2].spanType).toBe("tool_call");
    expect(lines[2].toolName).toBe("file_read");

    expect(lines[3]._type).toBe("span");
    expect(lines[3].spanType).toBe("llm_call");

    expect(lines[4]._type).toBe("_done");
    expect(lines[4].status).toBe("success");
    expect(lines[4].totalTokens).toBe(2500);
    expect(lines[4].totalCost).toBe(0.04);
  });

  test("trace 文件名格式正确", async () => {
    const traceId = await writer.startTrace("naming-agent");

    const files = await readdir(dir);
    expect(files).toHaveLength(1);
    expect(files[0]).toBe(`agent-${traceId}.jsonl`);
  });

  test("失败状态的 trace", async () => {
    const traceId = await writer.startTrace("fail-agent");

    await writer.writeLLMSpan(traceId, {
      model: "claude-3-5-sonnet",
      inputTokens: 500,
      outputTokens: 100,
      durationMs: 800,
    });

    await writer.endTrace(traceId, "failed", 600, 0.01);

    const filePath = join(dir, `agent-${traceId}.jsonl`);
    const lines = await readJsonl<any>(filePath);
    expect(lines).toHaveLength(3);
    expect(lines[2].status).toBe("failed");
  });
});
