import type { LLMClientConfig } from './types'
import { createChildLogger } from '../logger'

const log = createChildLogger('config-resolver')

export interface ModelConfigInput {
  router: Partial<LLMClientConfig>
  executor: Partial<LLMClientConfig>
}

export interface ResolvedConfig {
  router: LLMClientConfig
  executor: LLMClientConfig
}

/**
 * 解析和降级模型配置
 *
 * 降级策略：
 * 1. Router 优先使用 codeplan，如果不可用则降级到 executor 配置
 * 2. Executor 优先使用 claude，如果不可用则使用第一个可用的配置
 */
export function resolveModelConfig(input: ModelConfigInput): ResolvedConfig {
  const routerConfig = resolveRouterConfig(input.router, input.executor)
  const executorConfig = resolveExecutorConfig(input.executor, routerConfig)

  log.info({
    router: { provider: routerConfig.provider, model: routerConfig.defaultModel },
    executor: { provider: executorConfig.provider, model: executorConfig.defaultModel }
  }, 'Resolved model configuration')

  return { router: routerConfig, executor: executorConfig }
}

function resolveRouterConfig(
  router: Partial<LLMClientConfig>,
  executor: Partial<LLMClientConfig>
): LLMClientConfig {
  // 检查 router 配置是否可用（有 API key）
  const hasRouterConfig = router.apiKeys && router.apiKeys.length > 0 && router.apiKeys[0]

  if (hasRouterConfig && router.provider) {
    log.info({ provider: router.provider }, 'Using dedicated router config')
    return {
      provider: router.provider,
      apiKeys: router.apiKeys!,
      baseUrl: router.baseUrl || getDefaultBaseUrl(router.provider),
      defaultModel: router.defaultModel || getDefaultModel(router.provider),
      apiFormat: router.apiFormat
    }
  }

  // 降级到 executor 配置
  if (executor.apiKeys && executor.apiKeys.length > 0 && executor.provider) {
    log.warn('Router config unavailable, falling back to executor config')
    return {
      provider: executor.provider,
      apiKeys: executor.apiKeys,
      baseUrl: executor.baseUrl || getDefaultBaseUrl(executor.provider),
      defaultModel: executor.defaultModel || getDefaultModel(executor.provider),
      apiFormat: executor.apiFormat
    }
  }

  // 如果都没有，返回默认的 codeplan 配置（可能会失败，但至少有个配置）
  log.error('No valid LLM config found, using placeholder config')
  return {
    provider: 'codeplan',
    apiKeys: ['placeholder'],
    baseUrl: 'http://localhost:8080',
    defaultModel: 'gpt-3.5-turbo',
    apiFormat: 'openai'
  }
}

function resolveExecutorConfig(
  executor: Partial<LLMClientConfig>,
  fallbackRouter: LLMClientConfig
): LLMClientConfig {
  // 检查 executor 配置是否可用
  const hasExecutorConfig = executor.apiKeys && executor.apiKeys.length > 0 && executor.apiKeys[0]

  if (hasExecutorConfig && executor.provider) {
    log.info({ provider: executor.provider }, 'Using dedicated executor config')
    return {
      provider: executor.provider,
      apiKeys: executor.apiKeys!,
      baseUrl: executor.baseUrl || getDefaultBaseUrl(executor.provider),
      defaultModel: executor.defaultModel || getDefaultModel(executor.provider),
      apiFormat: executor.apiFormat
    }
  }

  // 降级到 router 配置
  log.warn('Executor config unavailable, falling back to router config')
  return fallbackRouter
}

function getDefaultBaseUrl(provider: string): string {
  switch (provider) {
    case 'claude': return 'https://api.anthropic.com'
    case 'openai': return 'https://api.openai.com'
    case 'codeplan': return 'http://localhost:8080'
    default: return 'http://localhost:8080'
  }
}

function getDefaultModel(provider: string): string {
  switch (provider) {
    case 'claude': return 'claude-3-5-sonnet-20241022'
    case 'openai': return 'gpt-4o-mini'
    case 'codeplan': return 'gpt-3.5-turbo'
    default: return 'gpt-3.5-turbo'
  }
}

/**
 * 验证配置是否有效（至少有一个 API key）
 */
export function validateConfig(config: Partial<LLMClientConfig>): boolean {
  return !!(config.apiKeys && config.apiKeys.length > 0 && config.apiKeys[0])
}
