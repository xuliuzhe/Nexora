import Anthropic from "@anthropic-ai/sdk";
import type { Message, LLMResponse, ToolCall } from "@nexora/shared";
import type { LLMClient, LLMClientConfig, ChatParams, ToolDefinition } from "./types";

/**
 * Convert our internal Message[] to Anthropic API message format.
 *
 * Key rules:
 * 1. system messages are filtered out (passed via the `system` parameter).
 * 2. assistant messages with toolCalls produce content blocks with text + tool_use.
 * 3. tool-role messages become user messages with tool_result content blocks.
 * 4. Consecutive messages with the same role are merged to satisfy the
 *    user/assistant alternation requirement.
 */
function convertMessages(messages: Message[]): Anthropic.MessageParam[] {
  const result: Anthropic.MessageParam[] = [];

  for (const msg of messages) {
    // Skip system messages — handled via the system parameter
    if (msg.role === "system") continue;

    if (msg.role === "tool") {
      // tool result → user message with tool_result content block
      const block: Anthropic.ToolResultBlockParam = {
        type: "tool_result",
        tool_use_id: msg.toolCallId ?? "",
        content: msg.content,
      };
      pushOrMerge(result, "user", [block]);
      continue;
    }

    if (msg.role === "assistant" && msg.toolCalls && msg.toolCalls.length > 0) {
      // assistant with tool calls → content blocks: optional text + tool_use blocks
      const blocks: Anthropic.ContentBlockParam[] = [];
      if (msg.content) {
        blocks.push({ type: "text", text: msg.content });
      }
      for (const tc of msg.toolCalls) {
        blocks.push({
          type: "tool_use",
          id: tc.id,
          name: tc.name,
          input: tc.input,
        });
      }
      pushOrMerge(result, "assistant", blocks);
      continue;
    }

    // Normal user or assistant message
    const role = msg.role === "user" ? "user" : "assistant";
    pushOrMerge(result, role, [{ type: "text", text: msg.content }]);
  }

  return result;
}

/**
 * Push a message or merge content blocks into the last message if same role.
 */
function pushOrMerge(
  result: Anthropic.MessageParam[],
  role: "user" | "assistant",
  content: Anthropic.ContentBlockParam[],
) {
  const last = result[result.length - 1];
  if (last && last.role === role) {
    // Merge content blocks
    if (Array.isArray(last.content)) {
      (last.content as Anthropic.ContentBlockParam[]).push(...content);
    } else {
      // last.content is a string — convert to block array
      last.content = [
        { type: "text", text: last.content as string },
        ...content,
      ];
    }
  } else {
    result.push({ role, content });
  }
}

function convertTools(tools: ToolDefinition[]): Anthropic.Tool[] {
  return tools.map((t) => ({
    name: t.name,
    description: t.description,
    input_schema: t.input_schema as Anthropic.Tool.InputSchema,
  }));
}

export class AnthropicClient implements LLMClient {
  readonly provider = "anthropic";
  readonly model: string;
  private client: Anthropic;
  private maxRetries: number;

  constructor(config: LLMClientConfig) {
    this.model = config.model;
    this.maxRetries = config.maxRetries ?? 2;
    this.client = new Anthropic({
      apiKey: config.apiKey,
      baseURL: config.baseUrl,
      maxRetries: this.maxRetries,
    });
  }

  async chat(params: ChatParams): Promise<LLMResponse> {
    const messages = convertMessages(params.messages);

    const requestParams: Anthropic.MessageCreateParamsNonStreaming = {
      model: this.model,
      max_tokens: params.maxTokens ?? 4096,
      messages,
    };

    if (params.systemPrompt) {
      requestParams.system = params.systemPrompt;
    }

    if (params.temperature !== undefined) {
      requestParams.temperature = params.temperature;
    }

    if (params.tools && params.tools.length > 0) {
      requestParams.tools = convertTools(params.tools);
    }

    const response = await this.client.messages.create(requestParams);

    // Extract text content and tool calls from response
    let textContent = "";
    const toolCalls: ToolCall[] = [];

    for (const block of response.content) {
      if (block.type === "text") {
        textContent += block.text;
      } else if (block.type === "tool_use") {
        toolCalls.push({
          id: block.id,
          name: block.name,
          input: block.input as Record<string, unknown>,
        });
      }
    }

    return {
      content: textContent,
      toolCalls: toolCalls.length > 0 ? toolCalls : undefined,
      usage: {
        inputTokens: response.usage.input_tokens,
        outputTokens: response.usage.output_tokens,
      },
      model: response.model,
      finishReason: response.stop_reason ?? "end_turn",
    };
  }
}
