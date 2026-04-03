import type { Message, LLMResponse, ToolCall } from "@nexora/shared";
import type { LLMClient, LLMClientConfig, ChatParams, ToolDefinition } from "./types";

interface OpenAIMessage {
  role: "system" | "user" | "assistant" | "tool";
  content: string | null;
  tool_calls?: OpenAIToolCall[];
  tool_call_id?: string;
}

interface OpenAIToolCall {
  id: string;
  type: "function";
  function: {
    name: string;
    arguments: string;
  };
}

interface OpenAITool {
  type: "function";
  function: {
    name: string;
    description: string;
    parameters: Record<string, unknown>;
  };
}

interface OpenAIChoice {
  index: number;
  message: {
    role: string;
    content: string | null;
    tool_calls?: OpenAIToolCall[];
  };
  finish_reason: string;
}

interface OpenAIResponse {
  id: string;
  model: string;
  choices: OpenAIChoice[];
  usage: {
    prompt_tokens: number;
    completion_tokens: number;
    total_tokens: number;
  };
}

function convertMessages(messages: Message[]): OpenAIMessage[] {
  const result: OpenAIMessage[] = [];

  for (const msg of messages) {
    if (msg.role === "system") {
      result.push({ role: "system", content: msg.content });
      continue;
    }

    if (msg.role === "tool") {
      result.push({
        role: "tool",
        content: msg.content,
        tool_call_id: msg.toolCallId ?? "",
      });
      continue;
    }

    if (msg.role === "assistant" && msg.toolCalls && msg.toolCalls.length > 0) {
      result.push({
        role: "assistant",
        content: msg.content || null,
        tool_calls: msg.toolCalls.map((tc) => ({
          id: tc.id,
          type: "function" as const,
          function: {
            name: tc.name,
            arguments: JSON.stringify(tc.input),
          },
        })),
      });
      continue;
    }

    result.push({
      role: msg.role as "user" | "assistant",
      content: msg.content,
    });
  }

  return result;
}

function convertTools(tools: ToolDefinition[]): OpenAITool[] {
  return tools.map((t) => ({
    type: "function" as const,
    function: {
      name: t.name,
      description: t.description,
      parameters: t.input_schema,
    },
  }));
}

async function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export class OpenAICompatClient implements LLMClient {
  readonly provider = "openai-compat";
  readonly model: string;
  private apiKey: string;
  private baseUrl: string;
  private maxRetries: number;

  constructor(config: LLMClientConfig) {
    this.model = config.model;
    this.apiKey = config.apiKey;
    this.baseUrl = (config.baseUrl ?? "https://api.openai.com/v1").replace(/\/+$/, "");
    this.maxRetries = config.maxRetries ?? 3;
  }

  async chat(params: ChatParams): Promise<LLMResponse> {
    const messages = convertMessages(params.messages);

    // If systemPrompt is provided and there's no system message at the front, prepend it
    if (params.systemPrompt) {
      const hasSystem = messages.length > 0 && messages[0].role === "system";
      if (!hasSystem) {
        messages.unshift({ role: "system", content: params.systemPrompt });
      }
    }

    const body: Record<string, unknown> = {
      model: this.model,
      messages,
      max_tokens: params.maxTokens ?? 4096,
    };

    if (params.temperature !== undefined) {
      body.temperature = params.temperature;
    }

    if (params.tools && params.tools.length > 0) {
      body.tools = convertTools(params.tools);
    }

    const response = await this.fetchWithRetry(`${this.baseUrl}/chat/completions`, body);

    const choice = response.choices[0];
    if (!choice) {
      throw new Error("No choices returned from OpenAI-compat API");
    }

    const toolCalls: ToolCall[] = [];
    if (choice.message.tool_calls) {
      for (const tc of choice.message.tool_calls) {
        toolCalls.push({
          id: tc.id,
          name: tc.function.name,
          input: JSON.parse(tc.function.arguments),
        });
      }
    }

    return {
      content: choice.message.content ?? "",
      toolCalls: toolCalls.length > 0 ? toolCalls : undefined,
      usage: {
        inputTokens: response.usage.prompt_tokens,
        outputTokens: response.usage.completion_tokens,
      },
      model: response.model,
      finishReason: choice.finish_reason,
    };
  }

  private async fetchWithRetry(url: string, body: Record<string, unknown>): Promise<OpenAIResponse> {
    let lastError: Error | undefined;

    for (let attempt = 0; attempt < this.maxRetries; attempt++) {
      try {
        const res = await fetch(url, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${this.apiKey}`,
          },
          body: JSON.stringify(body),
        });

        if (!res.ok) {
          const text = await res.text();
          const error = new Error(`OpenAI-compat API error ${res.status}: ${text}`);
          // Only retry on 429 (rate limit) or 5xx (server errors)
          if (res.status === 429 || res.status >= 500) {
            lastError = error;
            // Exponential backoff: 1s, 2s, 4s
            await sleep(Math.pow(2, attempt) * 1000);
            continue;
          }
          throw error;
        }

        return (await res.json()) as OpenAIResponse;
      } catch (err) {
        lastError = err instanceof Error ? err : new Error(String(err));
        // Retry on network errors
        if (attempt < this.maxRetries - 1) {
          await sleep(Math.pow(2, attempt) * 1000);
          continue;
        }
      }
    }

    throw lastError ?? new Error("OpenAI-compat API request failed after retries");
  }
}
