import type { LLMRequest, LLMResponse, LLMStreamChunk, LLMClientConfig } from './types'
import { RotatingClient } from './RotatingClient'

/**
 * OpenAI 兼容 API 客户端
 * 支持 OpenAI、CodePlan 以及其他兼容 OpenAI 格式的服务
 */
export class OpenAIClient extends RotatingClient {
  readonly provider: string

  constructor(config: LLMClientConfig) {
    super(config)
    this.provider = config.provider
  }

  async chat(request: LLMRequest): Promise<LLMResponse> {
    return this.withRetry(async () => {
      const res = await fetch(`${this.baseUrl}/v1/chat/completions`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${this.getKey()}`
        },
        body: JSON.stringify(this.buildRequestBody(request)),
        signal: request.abortSignal
      })

      if (!res.ok) {
        const body = await res.text().catch(() => '')
        const err: any = new Error(`${this.provider} API error: ${res.status} - ${body.slice(0, 200)}`)
        err.status = res.status
        throw err
      }

      return this.parseResponse(await res.json())
    })
  }

  async *chatStream(request: LLMRequest): AsyncIterable<LLMStreamChunk> {
    const res = await fetch(`${this.baseUrl}/v1/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${this.getKey()}`
      },
      body: JSON.stringify({
        model: request.model ?? this.defaultModel,
        messages: request.messages,
        temperature: request.temperature ?? 0.7,
        max_tokens: request.maxTokens ?? 4096,
        stream: true
      }),
      signal: request.abortSignal
    })

    if (!res.ok || !res.body) {
      const body = await res.text().catch(() => '')
      throw new Error(`${this.provider} stream error: ${res.status} - ${body.slice(0, 200)}`)
    }

    const reader = res.body.getReader()
    const decoder = new TextDecoder()
    let buffer = ''

    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      buffer += decoder.decode(value, { stream: true })
      const lines = buffer.split('\n')
      buffer = lines.pop() ?? ''

      for (const line of lines) {
        if (!line.startsWith('data: ')) continue
        const payload = line.slice(6).trim()
        if (payload === '[DONE]') {
          yield { content: '', done: true }
          return
        }

        try {
          const chunk = JSON.parse(payload)
          const content = chunk.choices?.[0]?.delta?.content ?? ''
          if (content) yield { content, done: false }
        } catch {
          // Skip invalid JSON
        }
      }
    }
  }
}
