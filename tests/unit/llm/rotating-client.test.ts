import { describe, it, expect, vi, beforeEach } from 'vitest'
import { RotatingClient } from '../../../src/main/llm/RotatingClient'
import type { LLMRequest, LLMResponse, LLMStreamChunk, LLMClientConfig } from '../../../src/main/llm/types'

/** Concrete test subclass to test abstract RotatingClient */
class TestClient extends RotatingClient {
  readonly provider = 'test'

  chatFn: ((request: LLMRequest) => Promise<LLMResponse>) | null = null
  chatStreamFn: ((request: LLMRequest) => AsyncIterable<LLMStreamChunk>) | null = null

  async chat(request: LLMRequest): Promise<LLMResponse> {
    if (this.chatFn) return this.chatFn(request)
    return this.withRetry(async () => {
      throw new Error('Not implemented')
    })
  }

  async *chatStream(request: LLMRequest): AsyncIterable<LLMStreamChunk> {
    if (this.chatStreamFn) yield* this.chatStreamFn(request)
    else throw new Error('Stream not implemented')
  }

  // Expose protected methods for testing
  public testGetKey(): string { return this.getKey() }
  public testRotateKey(): void { this.rotateKey() }
  public testWithRetry<T>(fn: () => Promise<T>): Promise<T> { return this.withRetry(fn) }

  // Set a chat implementation that is wrapped with retry logic
  public setChatImpl(fn: () => Promise<LLMResponse>): void {
    this.chatFn = () => this.withRetry(fn)
  }
}

function makeConfig(overrides?: Partial<LLMClientConfig>): LLMClientConfig {
  return {
    provider: 'claude',
    apiKeys: ['key-a', 'key-b', 'key-c'],
    baseUrl: 'https://api.example.com/',
    defaultModel: 'test-model',
    maxRetries: 2,
    retryDelay: 1,
    ...overrides
  }
}

describe('RotatingClient', () => {
  beforeEach(() => {
    vi.restoreAllMocks()
  })

  describe('key rotation', () => {
    it('should cycle through keys', () => {
      const client = new TestClient(makeConfig())
      expect(client.testGetKey()).toBe('key-a')
      client.testRotateKey()
      expect(client.testGetKey()).toBe('key-b')
      client.testRotateKey()
      expect(client.testGetKey()).toBe('key-c')
      client.testRotateKey()
      expect(client.testGetKey()).toBe('key-a') // wraps around
    })

    it('should handle single key', () => {
      const client = new TestClient(makeConfig({ apiKeys: ['only-key'] }))
      expect(client.testGetKey()).toBe('only-key')
      client.testRotateKey()
      expect(client.testGetKey()).toBe('only-key')
    })
  })

  describe('withRetry', () => {
    it('should return on first success', async () => {
      const client = new TestClient(makeConfig())
      const result = await client.testWithRetry(async () => 'success')
      expect(result).toBe('success')
    })

    it('should retry on 500 errors', async () => {
      const client = new TestClient(makeConfig())
      let attempt = 0

      const result = await client.testWithRetry(async () => {
        attempt++
        if (attempt <= 2) {
          const err: any = new Error('Server error')
          err.status = 500
          throw err
        }
        return 'recovered'
      })

      expect(attempt).toBe(3)
      expect(result).toBe('recovered')
    })

    it('should retry on 429 rate limit', async () => {
      const client = new TestClient(makeConfig())
      let attempt = 0

      const result = await client.testWithRetry(async () => {
        attempt++
        if (attempt === 1) {
          const err: any = new Error('Rate limited')
          err.status = 429
          throw err
        }
        return 'ok'
      })

      expect(attempt).toBe(2)
      expect(result).toBe('ok')
    })

    it('should NOT retry on 400 errors', async () => {
      const client = new TestClient(makeConfig())
      let attempt = 0

      await expect(client.testWithRetry(async () => {
        attempt++
        const err: any = new Error('Bad request')
        err.status = 400
        throw err
      })).rejects.toThrow('Bad request')

      expect(attempt).toBe(1)
    })

    it('should NOT retry on 404 errors', async () => {
      const client = new TestClient(makeConfig())
      let attempt = 0

      await expect(client.testWithRetry(async () => {
        attempt++
        const err: any = new Error('Not found')
        err.status = 404
        throw err
      })).rejects.toThrow('Not found')

      expect(attempt).toBe(1)
    })

    it('should throw after exhausting retries', async () => {
      const client = new TestClient(makeConfig({ maxRetries: 1 }))
      let attempt = 0

      await expect(client.testWithRetry(async () => {
        attempt++
        const err: any = new Error('Server error')
        err.status = 500
        throw err
      })).rejects.toThrow('Server error')

      expect(attempt).toBe(2) // initial + 1 retry
    })

    it('should retry on 401 (auth failure) and rotate key', async () => {
      const client = new TestClient({
        provider: 'claude', apiKeys: ['bad-key', 'good-key'],
        baseUrl: 'http://test', defaultModel: 'test', retryDelay: 1
      })
      let callCount = 0
      client.setChatImpl(async () => {
        callCount++
        if (callCount === 1) {
          const err: any = new Error('Unauthorized')
          err.status = 401
          throw err
        }
        return { content: 'ok', model: 'test', usage: { promptTokens: 0, completionTokens: 0 }, finishReason: 'stop' }
      })
      const res = await client.chat({ messages: [{ role: 'user', content: 'hi' }] })
      expect(res.content).toBe('ok')
      expect(callCount).toBe(2)
    })

    it('should retry on 503 (service unavailable)', async () => {
      const client = new TestClient({
        provider: 'claude', apiKeys: ['k1'],
        baseUrl: 'http://test', defaultModel: 'test', retryDelay: 1
      })
      let callCount = 0
      client.setChatImpl(async () => {
        callCount++
        if (callCount === 1) {
          const err: any = new Error('Service Unavailable')
          err.status = 503
          throw err
        }
        return { content: 'recovered', model: 'test', usage: { promptTokens: 0, completionTokens: 0 }, finishReason: 'stop' }
      })
      const res = await client.chat({ messages: [{ role: 'user', content: 'hi' }] })
      expect(res.content).toBe('recovered')
      expect(callCount).toBe(2)
    })
  })

  describe('constructor', () => {
    it('should strip trailing slash from baseUrl', () => {
      const client = new TestClient(makeConfig({ baseUrl: 'https://api.example.com/' }))
      // Access through the protected field via any
      expect((client as any).baseUrl).toBe('https://api.example.com')
    })

    it('should use defaults for maxRetries and retryDelay', () => {
      const client = new TestClient(makeConfig({ maxRetries: undefined, retryDelay: undefined }))
      expect((client as any).maxRetries).toBe(3)
      expect((client as any).retryDelay).toBe(1000)
    })
  })

  describe('chatStreamWithFallback', () => {
    it('should yield stream chunks when stream succeeds', async () => {
      const client = new TestClient(makeConfig())
      const chunks: LLMStreamChunk[] = [
        { content: 'Hello', done: false },
        { content: ' World', done: false },
        { content: '', done: true }
      ]

      client.chatStreamFn = async function* () {
        for (const chunk of chunks) yield chunk
      }

      const result: LLMStreamChunk[] = []
      for await (const chunk of client.chatStreamWithFallback({ messages: [{ role: 'user', content: 'Hi' }] })) {
        result.push(chunk)
      }

      expect(result).toEqual(chunks)
    })

    it('should fall back to chat when stream fails', async () => {
      const client = new TestClient(makeConfig())

      client.chatStreamFn = async function* () {
        throw new Error('Stream broken')
      }

      client.chatFn = async () => ({
        content: 'Fallback response',
        model: 'test-model',
        usage: { promptTokens: 10, completionTokens: 5 },
        finishReason: 'stop'
      })

      const result: LLMStreamChunk[] = []
      for await (const chunk of client.chatStreamWithFallback({ messages: [{ role: 'user', content: 'Hi' }] })) {
        result.push(chunk)
      }

      expect(result).toEqual([{ content: 'Fallback response', done: true }])
    })
  })
})
