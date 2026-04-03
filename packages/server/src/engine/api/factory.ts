import type { LLMClient, LLMClientConfig } from "./types";
import { AnthropicClient } from "./anthropic";
import { OpenAICompatClient } from "./openai-compat";

export function createLLMClient(config: LLMClientConfig): LLMClient {
  switch (config.provider) {
    case "anthropic":
      return new AnthropicClient(config);
    case "openai-compat":
      return new OpenAICompatClient(config);
    default:
      throw new Error(`Unknown LLM provider: ${(config as any).provider}`);
  }
}
