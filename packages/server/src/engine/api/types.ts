import type { Message, ToolCall, LLMResponse } from "@nexora/shared";

export interface LLMClientConfig {
  provider: "anthropic" | "openai-compat";
  apiKey: string;
  baseUrl?: string;
  model: string;
  maxRetries?: number;
}

export interface LLMClient {
  provider: string;
  model: string;
  chat(params: ChatParams): Promise<LLMResponse>;
}

export interface ToolDefinition {
  name: string;
  description: string;
  input_schema: Record<string, unknown>;
}

export interface ChatParams {
  messages: Message[];
  systemPrompt?: string;
  tools?: ToolDefinition[];
  maxTokens?: number;
  temperature?: number;
}
