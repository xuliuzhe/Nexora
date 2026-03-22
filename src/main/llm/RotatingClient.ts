import type { LLMClientConfig, LLMRequest, LLMResponse, LLMStreamChunk, LLMClient } from './types'
import { createChildLogger } from '../logger'

const log = createChildLogger('llm')

export abstract class RotatingClient implements LLMClient {
  abstract readonly provider: string
  protected keys: string[]
  protected currentKeyIndex = 0
  protected maxRetries: number
  protected retryDelay: number
  protected baseUrl: string
  protected defaultModel: string

  constructor(config: LLMClientConfig) {
    this.keys = config.apiKeys
    this.maxRetries = config.maxRetries ?? 3
    this.retryDelay = config.retryDelay ?? 1000
    this.baseUrl = config.baseUrl.replace(/\/$/, '')
    this.defaultModel = config.defaultModel
  }

  protected getKey(): string {
    return this.keys[this.currentKeyIndex % this.keys.length]
  }

  protected rotateKey(): void {
    this.currentKeyIndex = (this.currentKeyIndex + 1) % this.keys.length
    log.debug({ keyIndex: this.currentKeyIndex }, 'Rotated API key')
  }

  protected async withRetry<T>(fn: () => Promise<T>): Promise<T> {
    let lastError: Error | null = null
    for (let attempt = 0; attempt <= this.maxRetries; attempt++) {
      try {
        return await fn()
      } catch (err: any) {
        lastError = err
        const status = err?.status ?? err?.statusCode ?? 0
        // Only retry on rate limit, auth failure, server errors
        if (![401, 429, 503].includes(status) && status < 500) throw err
        log.warn({ attempt, status, provider: this.provider }, 'LLM request failed, retrying')
        this.rotateKey()
        if (attempt < this.maxRetries) {
          await new Promise(r => setTimeout(r, this.retryDelay * Math.pow(2, attempt)))
        }
      }
    }
    throw lastError
  }

  protected buildRequestBody(request: LLMRequest): Record<string, unknown> {
    const body: Record<string, unknown> = {
      model: request.model ?? this.defaultModel,
      messages: request.messages.map(m => {
        if (m.role === 'tool') {
          return { role: 'tool', tool_call_id: m.toolCallId, content: m.content }
        }
        if (m.role === 'assistant' && m.toolCalls) {
          return {
            role: 'assistant', content: m.content,
            tool_calls: m.toolCalls.map(tc => ({
              id: tc.id, type: 'function',
              function: { name: tc.function.name, arguments: tc.function.arguments }
            }))
          }
        }
        return { role: m.role, content: m.content }
      }),
      temperature: request.temperature ?? 0.7,
      max_tokens: request.maxTokens ?? 4096,
      stream: false
    }
    if (request.tools?.length) {
      body.tools = request.tools
      body.tool_choice = request.toolChoice ?? 'auto'
    }
    return body
  }

  protected parseResponse(data: any): LLMResponse {
    const choice = data.choices[0]
    return {
      content: choice.message.content ?? '',
      model: data.model,
      usage: {
        promptTokens: data.usage?.prompt_tokens ?? 0,
        completionTokens: data.usage?.completion_tokens ?? 0
      },
      finishReason: choice.finish_reason,
      toolCalls: choice.message.tool_calls?.map((tc: any) => ({
        id: tc.id, type: 'function' as const,
        function: { name: tc.function.name, arguments: tc.function.arguments }
      }))
    }
  }

  abstract chat(request: LLMRequest): Promise<LLMResponse>
  abstract chatStream(request: LLMRequest): AsyncIterable<LLMStreamChunk>

  /** Stream fallback mode (OpenClaw pattern): stream fails → degrade to non-stream */
  async *chatStreamWithFallback(request: LLMRequest): AsyncIterable<LLMStreamChunk> {
    try {
      yield* this.chatStream(request)
    } catch (streamErr) {
      log.warn({ err: streamErr, provider: this.provider }, 'Stream failed, falling back to non-stream')
      const response = await this.chat({ ...request, stream: false })
      yield { content: response.content, done: true }
    }
  }
}
