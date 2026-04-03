import type { Message, ToolCall } from "@nexora/shared";
import type { ToolResult } from "../tools/types.js";
import type { QueryEngineConfig, QueryResult } from "./types.js";

const DEFAULT_MAX_TOOL_ROUNDS = 20;

export async function queryEngine(
  config: QueryEngineConfig,
  userMessages: Message[],
): Promise<QueryResult> {
  const {
    client,
    tools,
    systemPrompt,
    maxToolRounds = DEFAULT_MAX_TOOL_ROUNDS,
    onToolCall,
    onToolResult,
  } = config;

  const toolMap = new Map(tools.map((t) => [t.name, t]));
  const toolDefs = tools.map((t) => t.toJSON());

  const messages: Message[] = [...userMessages];
  const allToolResults: ToolResult[] = [];
  let totalInputTokens = 0;
  let totalOutputTokens = 0;

  for (let round = 0; round < maxToolRounds; round++) {
    const response = await client.chat({
      messages,
      systemPrompt,
      tools: toolDefs.length > 0 ? toolDefs : undefined,
    });

    totalInputTokens += response.usage.inputTokens;
    totalOutputTokens += response.usage.outputTokens;

    // No tool calls — return final result
    if (!response.toolCalls || response.toolCalls.length === 0) {
      messages.push({ role: "assistant", content: response.content });
      return {
        content: response.content,
        messages,
        toolResults: allToolResults,
        usage: { inputTokens: totalInputTokens, outputTokens: totalOutputTokens },
      };
    }

    // Assistant message with toolCalls — must preserve toolCalls field
    messages.push({
      role: "assistant",
      content: response.content,
      toolCalls: response.toolCalls,
    });

    // Execute each tool call
    for (const toolCall of response.toolCalls) {
      const result = await executeTool(toolMap, toolCall, onToolCall, onToolResult);
      allToolResults.push(result);

      messages.push({
        role: "tool",
        content: result.success ? result.output : `Error: ${result.error ?? result.output}`,
        toolCallId: toolCall.id,
      });
    }
  }

  // Exceeded maxToolRounds
  const warning = `已达到最大工具调用轮数限制 (${maxToolRounds})，停止执行。`;
  messages.push({ role: "assistant", content: warning });

  return {
    content: warning,
    messages,
    toolResults: allToolResults,
    usage: { inputTokens: totalInputTokens, outputTokens: totalOutputTokens },
  };
}

async function executeTool(
  toolMap: Map<string, { name: string; inputSchema: { parse: (v: unknown) => unknown }; call: (input: any) => Promise<ToolResult> }>,
  toolCall: ToolCall,
  onToolCall?: (toolName: string, input: Record<string, unknown>) => void,
  onToolResult?: (toolName: string, result: ToolResult) => void,
): Promise<ToolResult> {
  const tool = toolMap.get(toolCall.name);

  if (!tool) {
    const result: ToolResult = {
      success: false,
      output: "",
      error: `Unknown tool: ${toolCall.name}`,
    };
    onToolResult?.(toolCall.name, result);
    return result;
  }

  onToolCall?.(toolCall.name, toolCall.input);

  try {
    const validatedInput = tool.inputSchema.parse(toolCall.input);
    const result = await tool.call(validatedInput);
    onToolResult?.(toolCall.name, result);
    return result;
  } catch (err) {
    const result: ToolResult = {
      success: false,
      output: "",
      error: err instanceof Error ? err.message : String(err),
    };
    onToolResult?.(toolCall.name, result);
    return result;
  }
}
