import { join } from "node:path";
import { appendJsonl } from "../storage/jsonl";

export interface ToolSpan {
  toolName: string;
  input: unknown;
  output: unknown;
  durationMs: number;
}

export interface LLMSpan {
  model: string;
  inputTokens: number;
  outputTokens: number;
  durationMs: number;
}

/**
 * AgentTraceWriter — 为 Agent 自由执行写入 JSONL 追踪文件。
 *
 * 文件格式：
 * - 第一行 _meta: { id, type: "agent", agentName, conversationId, startedAt }
 * - 中间行: { spanType: "tool_call" | "llm_call", ... }
 * - 最后一行 _done: { status, finishedAt, totalTokens, totalCost }
 */
export class AgentTraceWriter {
  constructor(private tracesDir: string) {}

  /**
   * 开始一个新的 Agent 追踪。写入 _meta 行并返回 traceId。
   */
  async startTrace(
    agentName: string,
    conversationId?: string,
  ): Promise<string> {
    const traceId = crypto.randomUUID();
    const filePath = this.filePath(traceId);

    await appendJsonl(filePath, {
      _type: "_meta",
      id: traceId,
      type: "agent",
      agentName,
      conversationId: conversationId ?? null,
      startedAt: new Date().toISOString(),
    });

    return traceId;
  }

  /**
   * 写入一个工具调用 span。
   */
  async writeToolSpan(traceId: string, span: ToolSpan): Promise<void> {
    await appendJsonl(this.filePath(traceId), {
      _type: "span",
      spanType: "tool_call",
      toolName: span.toolName,
      input: span.input,
      output: span.output,
      durationMs: span.durationMs,
      timestamp: new Date().toISOString(),
    });
  }

  /**
   * 写入一个 LLM 调用 span。
   */
  async writeLLMSpan(traceId: string, span: LLMSpan): Promise<void> {
    await appendJsonl(this.filePath(traceId), {
      _type: "span",
      spanType: "llm_call",
      model: span.model,
      inputTokens: span.inputTokens,
      outputTokens: span.outputTokens,
      durationMs: span.durationMs,
      timestamp: new Date().toISOString(),
    });
  }

  /**
   * 结束追踪，写入 _done 行。
   */
  async endTrace(
    traceId: string,
    status: string,
    totalTokens: number,
    totalCost: number,
  ): Promise<void> {
    await appendJsonl(this.filePath(traceId), {
      _type: "_done",
      id: traceId,
      status,
      finishedAt: new Date().toISOString(),
      totalTokens,
      totalCost,
    });
  }

  /** 根据 traceId 生成文件路径 */
  private filePath(traceId: string): string {
    return join(this.tracesDir, `agent-${traceId}.jsonl`);
  }
}
