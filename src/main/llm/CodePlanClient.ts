import type { LLMClientConfig } from './types'
import { OpenAIClient } from './OpenAIClient'

/**
 * @deprecated 使用 OpenAIClient 代替
 * 保留此类仅为向后兼容
 */
export class CodePlanClient extends OpenAIClient {
  constructor(config: LLMClientConfig) {
    super(config)
  }
}
