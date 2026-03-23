import type { LLMClientConfig } from './types'
import { OpenAIClient } from './OpenAIClient'

/**
 * @deprecated 使用 OpenAIClient 或 AnthropicClient 代替
 * 保留此类仅为向后兼容
 *
 * 注意：这个类使用 OpenAI 兼容格式，不是 Anthropic 原生格式
 */
export class ClaudeClient extends OpenAIClient {
  constructor(config: LLMClientConfig) {
    super(config)
  }
}
