import { describe, it, expect } from 'vitest'
import { createLLMClient, createDualClients } from '../../../src/main/llm/ClientFactory'
import { AnthropicClient } from '../../../src/main/llm/AnthropicClient'
import { OpenAIClient } from '../../../src/main/llm/OpenAIClient'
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
  it('should create AnthropicClient for claude provider', () => {
    const client = createLLMClient(makeConfig('claude'))
    expect(client).toBeInstanceOf(AnthropicClient)
    expect(client.provider).toBe('anthropic')
  })

  it('should create OpenAIClient for codeplan provider', () => {
    const client = createLLMClient(makeConfig('codeplan'))
    expect(client).toBeInstanceOf(OpenAIClient)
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

    expect(result.routerClient).toBeInstanceOf(AnthropicClient)
    expect(result.executorClient).toBeInstanceOf(OpenAIClient)
    expect(result.routerClient.provider).toBe('anthropic')
    expect(result.executorClient.provider).toBe('codeplan')
  })
})
