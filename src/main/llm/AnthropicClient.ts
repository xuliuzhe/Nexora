import type { LLMRequest, LLMResponse, LLMStreamChunk, LLMClientConfig } from './types'
import { RotatingClient } from './RotatingClient'

/**
 * Anthropic 原生 API 客户端
 * 使用 Anthropic Messages API 格式
 */
export class AnthropicClient extends RotatingClient {
  readonly provider = 'anthropic'

  constructor(config: LLMClientConfig) {
    super(config)
  }

  async chat(request: LLMRequest): Promise<LLMResponse> {
    return this.withRetry(async () => {
      // Anthropic 原生格式
      const messages = request.messages.filter(m => m.role !== 'system').map(m => ({
        role: m.role === 'assistant' ? 'assistant' : 'user',
        content: m.content
      }))

      const systemMessages = request.messages.filter(m => m.role === 'system').map(m => m.content)
      const systemPrompt = systemMessages.length > 0 ? systemMessages.join('\n\n') : undefined

      const res = await fetch(`${this.baseUrl}/anthropic/v1/messages`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-api-key': this.getKey(),
          'anthropic-version': '2023-06-01'
        },
        body: JSON.stringify({
          model: request.model ?? this.defaultModel,
          messages,
          system: systemPrompt,
          max_tokens: request.maxTokens ?? 4096,
          temperature: request.temperature ?? 0.7
        }),
        signal: request.abortSignal
      })

      if (!res.ok) {
        const body = await res.text().catch(() => '')
        const err: any = new Error(`Anthropic API error: ${res.status} - ${body.slice(0, 200)}`)
        err.status = res.status
        throw err
      }

      const data = await res.json() as any

      return {
        content: data.content?.[0]?.text || '',
        model: data.model,
        usage: {
          promptTokens: data.usage?.input_tokens || 0,
          completionTokens: data.usage?.output_tokens || 0
        },
        finishReason: data.stop_reason || 'stop'
      }
    })
  }

  async *chatStream(request: LLMRequest): AsyncIterable<LLMStreamChunk> {
    const messages = request.messages.filter(m => m.role !== 'system').map(m => ({
      role: m.role === 'assistant' ? 'assistant' : 'user',
      content: m.content
    }))

    const systemMessages = request.messages.filter(m => m.role === 'system').map(m => m.content)
    const systemPrompt = systemMessages.length > 0 ? systemMessages.join('\n\n') : undefined

    const res = await fetch(`${this.baseUrl}/anthropic/v1/messages`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': this.getKey(),
        'anthropic-version': '2023-06-01'
      },
      body: JSON.stringify({
        model: request.model ?? this.defaultModel,
        messages,
        system: systemPrompt,
        max_tokens: request.maxTokens ?? 4096,
        temperature: request.temperature ?? 0.7,
        stream: true
      }),
      signal: request.abortSignal
    })

    if (!res.ok || !res.body) {
      const body = await res.text().catch(() => '')
      throw new Error(`Anthropic stream error: ${res.status} - ${body.slice(0, 200)}`)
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
          if (chunk.type === 'content_block_delta') {
            const content = chunk.delta?.text || ''
            if (content) yield { content, done: false }
          } else if (chunk.type === 'message_stop') {
            yield { content: '', done: true }
            return
          }
        } catch {
          // Skip invalid JSON
        }
      }
    }
  }
}
