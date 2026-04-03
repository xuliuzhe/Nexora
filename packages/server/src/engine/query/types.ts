import type { Message } from "@nexora/shared";
import type { LLMClient } from "../api/types.js";
import type { Tool, ToolResult } from "../tools/types.js";

export interface QueryEngineConfig {
  client: LLMClient;
  tools: Tool[];
  systemPrompt: string;
  maxToolRounds?: number;
  onToolCall?: (toolName: string, input: Record<string, unknown>) => void;
  onToolResult?: (toolName: string, result: ToolResult) => void;
}

export interface QueryResult {
  content: string;
  messages: Message[];
  toolResults: ToolResult[];
  usage: { inputTokens: number; outputTokens: number };
}
