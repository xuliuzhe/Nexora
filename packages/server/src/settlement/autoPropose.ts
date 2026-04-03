import type { LLMClient } from "../engine/api/types.js";
import type { SettleProposal } from "./types.js";

export interface SettlementContext {
  agentName: string;
  messages: Array<{ role: string; content: string }>;
  toolResults: Array<{ toolName: string; output: string }>;
  traceId?: string;
}

const ANALYSIS_PROMPT = `Analyze the following agent execution trace and determine if any repetitive or automatable patterns exist that should be codified into a reusable workflow or script.

Consider these signals:
1. A sequence of tool calls that follow a predictable pattern
2. Command executions that could be scripted
3. Multi-step processes that are likely to be repeated

If you find a pattern worth codifying, output a JSON object with:
- type: "workflow" or "script"
- title: a short descriptive title
- description: what this workflow/script does and when to use it
- content: an object describing the workflow steps or script content

If there is nothing worth codifying (e.g., simple Q&A, one-off tasks), output null.
Only output valid JSON or the word null, no markdown fences or extra text.

Agent: {agentName}

Messages:
{messages}

Tool Results:
{toolResults}
`;

/**
 * 分析执行结果，决定是否值得沉淀为工作流/脚本。
 * 让 LLM 分析执行链路，如果包含重复性的步骤序列，提议沉淀。
 */
export async function analyzeForSettlement(
  context: SettlementContext,
  client: LLMClient,
): Promise<{
  shouldPropose: boolean;
  proposal?: Omit<SettleProposal, "id" | "createdAt" | "status">;
} | null> {
  // 如果没有工具调用结果，简单对话不值得沉淀
  if (context.toolResults.length === 0) {
    return null;
  }

  const messagesText = context.messages
    .map((m) => `${m.role}: ${m.content}`)
    .join("\n");

  const toolResultsText = context.toolResults
    .map((t) => `[${t.toolName}]: ${t.output}`)
    .join("\n");

  const prompt = ANALYSIS_PROMPT.replace("{agentName}", context.agentName)
    .replace("{messages}", messagesText)
    .replace("{toolResults}", toolResultsText);

  const response = await client.chat({
    messages: [{ role: "user", content: prompt }],
    temperature: 0,
  });

  try {
    const parsed = JSON.parse(response.content);

    if (parsed === null) {
      return null;
    }

    if (
      typeof parsed !== "object" ||
      !parsed.type ||
      !parsed.title ||
      !parsed.description
    ) {
      return null;
    }

    return {
      shouldPropose: true,
      proposal: {
        type: parsed.type as "workflow" | "script",
        title: parsed.title,
        description: parsed.description,
        content: parsed.content ?? {},
        sourceTraceId: context.traceId,
      },
    };
  } catch {
    return null;
  }
}
