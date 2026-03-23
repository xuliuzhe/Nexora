import type { LLMClient, LLMClientConfig } from './types'
import { AnthropicClient } from './AnthropicClient'
import { OpenAIClient } from './OpenAIClient'

/**
 * 创建 LLM 客户端
 * 优先根据 apiFormat 选择，其次根据 provider 选择
 */
export function createLLMClient(config: LLMClientConfig): LLMClient {
  // 如果指定了 apiFormat，优先使用
  if (config.apiFormat === 'claude') {
    return new AnthropicClient(config)
  }
  if (config.apiFormat === 'openai') {
    return new OpenAIClient(config)
  }

  // 否则根据 provider 使用默认格式
  switch (config.provider) {
    case 'claude':
      // Claude provider 默认使用原生格式（但可以被 apiFormat 覆盖）
      return new AnthropicClient(config)
    case 'openai':
    case 'codeplan':
      // OpenAI 和 CodePlan 使用 OpenAI 兼容格式
      return new OpenAIClient(config)
    default:
      throw new Error(`Unknown LLM provider: ${(config as any).provider}`)
  }
}

export function createDualClients(configs: {
  router: LLMClientConfig
  executor: LLMClientConfig
}): { routerClient: LLMClient; executorClient: LLMClient } {
  return {
    routerClient: createLLMClient(configs.router),
    executorClient: createLLMClient(configs.executor)
  }
}

