import { describe, it, expect, vi, beforeEach } from 'vitest'
import { ClaudeClient } from '../../../src/main/llm/ClaudeClient'
import type { LLMClientConfig, LLMRequest } from '../../../src/main/llm/types'

function makeConfig(overrides?: Partial<LLMClientConfig>): LLMClientConfig {
  return {
    provider: 'claude',
    apiKeys: ['key-1', 'key-2'],
    baseUrl: 'https://api.example.com',
    defaultModel: 'claude-3',
    maxRetries: 2,
    retryDelay: 1,
    ...overrides
  }
}

function makeRequest(overrides?: Partial<LLMRequest>): LLMRequest {
  return {
    messages: [{ role: 'user', content: 'Hello' }],
    ...overrides
  }
}

function mockFetchOk(data: any) {
  return vi.spyOn(globalThis, 'fetch').mockResolvedValue({
    ok: true,
    status: 200,
    json: async () => data,
    body: null
  } as any)
}

const GOOD_RESPONSE = {
  model: 'claude-3',
  choices: [{ message: { content: 'Hi there!' }, finish_reason: 'stop' }],
  usage: { prompt_tokens: 10, completion_tokens: 5 }
}

describe('ClaudeClient', () => {
  beforeEach(() => {
    vi.restoreAllMocks()
  })

  it('should send correct request and parse response', async () => {
    const fetchSpy = mockFetchOk(GOOD_RESPONSE)
    const client = new ClaudeClient(makeConfig())

    const result = await client.chat(makeRequest())

    expect(fetchSpy).toHaveBeenCalledOnce()
    const [url, options] = fetchSpy.mock.calls[0]
    expect(url).toBe('https://api.example.com/v1/chat/completions')
    expect(options.method).toBe('POST')
    expect(options.headers['Authorization']).toBe('Bearer key-1')
    expect(options.headers['Content-Type']).toBe('application/json')

    const body = JSON.parse(options.body)
    expect(body.model).toBe('claude-3')
    expect(body.messages).toEqual([{ role: 'user', content: 'Hello' }])
    expect(body.stream).toBe(false)
    expect(body.temperature).toBe(0.7)
    expect(body.max_tokens).toBe(4096)

    expect(result.content).toBe('Hi there!')
    expect(result.model).toBe('claude-3')
    expect(result.usage.promptTokens).toBe(10)
    expect(result.usage.completionTokens).toBe(5)
    expect(result.finishReason).toBe('stop')
  })

  it('should use custom model, temperature, and maxTokens from request', async () => {
    const fetchSpy = mockFetchOk(GOOD_RESPONSE)
    const client = new ClaudeClient(makeConfig())

    await client.chat(makeRequest({ model: 'claude-4', temperature: 0.2, maxTokens: 1024 }))

    const body = JSON.parse(fetchSpy.mock.calls[0][1].body)
    expect(body.model).toBe('claude-4')
    expect(body.temperature).toBe(0.2)
    expect(body.max_tokens).toBe(1024)
  })

  it('should retry on 429 with key rotation', async () => {
    let callCount = 0
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async () => {
      callCount++
      if (callCount <= 2) {
        const err: any = new Error('Rate limited')
        return { ok: false, status: 429, text: async () => '', json: async () => ({}) } as any
      }
      return {
        ok: true,
        status: 200,
        json: async () => GOOD_RESPONSE
      } as any
    })

    const client = new ClaudeClient(makeConfig())
    const result = await client.chat(makeRequest())

    expect(callCount).toBe(3)
    expect(result.content).toBe('Hi there!')
    // First call used key-1, after rotation it used key-2, then key-1 again
    const firstCallAuth = fetchSpy.mock.calls[0][1].headers['Authorization']
    const secondCallAuth = fetchSpy.mock.calls[1][1].headers['Authorization']
    const thirdCallAuth = fetchSpy.mock.calls[2][1].headers['Authorization']
    expect(firstCallAuth).toBe('Bearer key-1')
    expect(secondCallAuth).toBe('Bearer key-2')
    expect(thirdCallAuth).toBe('Bearer key-1')
  })

  it('should throw on non-retryable errors (e.g., 400)', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue({
      ok: false,
      status: 400,
      text: async () => '',
      json: async () => ({})
    } as any)

    const client = new ClaudeClient(makeConfig())
    await expect(client.chat(makeRequest())).rejects.toThrow('claude API error: 400')
  })

  it('should support abort signal', async () => {
    const controller = new AbortController()
    controller.abort()

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (_url, options: any) => {
      options.signal?.throwIfAborted()
      return { ok: true, status: 200, json: async () => GOOD_RESPONSE } as any
    })

    const client = new ClaudeClient(makeConfig())
    await expect(
      client.chat(makeRequest({ abortSignal: controller.signal }))
    ).rejects.toThrow()
  })

  it('should have provider set to claude', () => {
    const client = new ClaudeClient(makeConfig())
    expect(client.provider).toBe('claude')
  })

  it('should parse SSE stream chunks', async () => {
    // Create a mock SSE stream
    const sseData = [
      'data: {"choices":[{"delta":{"content":"Hello"}}]}\n\n',
      'data: {"choices":[{"delta":{"content":" World"}}]}\n\n',
      'data: [DONE]\n\n'
    ]

    const encoder = new TextEncoder()
    const stream = new ReadableStream({
      start(controller) {
        for (const chunk of sseData) {
          controller.enqueue(encoder.encode(chunk))
        }
        controller.close()
      }
    })

    vi.spyOn(globalThis, 'fetch').mockResolvedValue({
      ok: true,
      body: stream
    } as Response)

    const client = new ClaudeClient({
      provider: 'claude', apiKeys: ['key1'],
      baseUrl: 'http://gateway:8080', defaultModel: 'claude-3'
    })

    const chunks: string[] = []
    for await (const chunk of client.chatStream({ messages: [{ role: 'user', content: 'Hi' }] })) {
      if (chunk.content) chunks.push(chunk.content)
    }

    expect(chunks).toEqual(['Hello', ' World'])
  })
})
