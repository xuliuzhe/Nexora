import { describe, it, expect } from 'vitest'
import { createLLMClient, createDualClients } from '../../../src/main/llm/ClientFactory'
import { ClaudeClient } from '../../../src/main/llm/ClaudeClient'
import { CodePlanClient } from '../../../src/main/llm/CodePlanClient'
import type { LLMClientConfig } from '../../../src/main/llm/types'

function makeConfig(provider: 'claude' | 'codeplan'): LLMClientConfig {
  return {
    provider,
    apiKeys: ['key-1'],
    baseUrl: 'https://api.example.com',
    defaultModel: 'test-model'
  }
}

describe('ClientFactory', () => {
  it('should create ClaudeClient for claude provider', () => {
    const client = createLLMClient(makeConfig('claude'))
    expect(client).toBeInstanceOf(ClaudeClient)
    expect(client.provider).toBe('claude')
  })

  it('should create CodePlanClient for codeplan provider', () => {
    const client = createLLMClient(makeConfig('codeplan'))
    expect(client).toBeInstanceOf(CodePlanClient)
    expect(client.provider).toBe('codeplan')
  })

  it('should throw on unknown provider', () => {
    expect(() => createLLMClient({ provider: 'unknown' as any, apiKeys: ['k'], baseUrl: 'http://x', defaultModel: 'm' }))
      .toThrow('Unknown LLM provider: unknown')
  })

  it('should create dual clients', () => {
    const result = createDualClients({
      router: makeConfig('claude'),
      executor: makeConfig('codeplan')
    })

    expect(result.routerClient).toBeInstanceOf(ClaudeClient)
    expect(result.executorClient).toBeInstanceOf(CodePlanClient)
    expect(result.routerClient.provider).toBe('claude')
    expect(result.executorClient.provider).toBe('codeplan')
  })
})
