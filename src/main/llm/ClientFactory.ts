import type { LLMClient, LLMClientConfig } from './types'
import { ClaudeClient } from './ClaudeClient'
import { CodePlanClient } from './CodePlanClient'

export function createLLMClient(config: LLMClientConfig): LLMClient {
  switch (config.provider) {
    case 'claude': return new ClaudeClient(config)
    case 'codeplan': return new CodePlanClient(config)
    default: throw new Error(`Unknown LLM provider: ${(config as any).provider}`)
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
