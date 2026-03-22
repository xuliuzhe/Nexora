import { describe, it, expect, vi } from 'vitest'
import { RotatingClient } from '../../../src/main/llm/RotatingClient'
import type { LLMRequest, LLMResponse, LLMStreamChunk } from '../../../src/main/llm/types'

class TestClient extends RotatingClient {
  readonly provider = 'test'

  async chat(request: LLMRequest): Promise<LLMResponse> {
    throw new Error('Not implemented')
  }
  async *chatStream(request: LLMRequest): AsyncIterable<LLMStreamChunk> {
    throw new Error('Not implemented')
  }

  // Expose protected methods
  public testBuildRequestBody(request: LLMRequest) { return this.buildRequestBody(request) }
  public testParseResponse(data: any) { return this.parseResponse(data) }
}

const client = new TestClient({
  provider: 'claude', apiKeys: ['k1'],
  baseUrl: 'http://test', defaultModel: 'test-model'
})

describe('buildRequestBody', () => {
  it('should build basic request without tools', () => {
    const body = client.testBuildRequestBody({
      messages: [{ role: 'user', content: 'hello' }],
      temperature: 0.5
    })
    expect(body.model).toBe('test-model')
    expect(body.messages).toEqual([{ role: 'user', content: 'hello' }])
    expect(body.temperature).toBe(0.5)
    expect(body).not.toHaveProperty('tools')
  })

  it('should include tools when provided', () => {
    const body = client.testBuildRequestBody({
      messages: [{ role: 'user', content: 'hi' }],
      tools: [{
        type: 'function',
        function: { name: 'test', description: 'test tool', parameters: {} }
      }]
    })
    expect(body.tools).toHaveLength(1)
    expect(body.tool_choice).toBe('auto')
  })

  it('should serialize assistant tool_calls messages', () => {
    const body = client.testBuildRequestBody({
      messages: [{
        role: 'assistant',
        content: '',
        toolCalls: [{ id: 'tc1', type: 'function', function: { name: 'run', arguments: '{}' } }]
      }]
    })
    const msg = (body.messages as any[])[0]
    expect(msg.role).toBe('assistant')
    expect(msg.tool_calls).toHaveLength(1)
    expect(msg.tool_calls[0].id).toBe('tc1')
  })

  it('should serialize tool result messages', () => {
    const body = client.testBuildRequestBody({
      messages: [{
        role: 'tool',
        content: 'result text',
        toolCallId: 'tc1'
      }]
    })
    const msg = (body.messages as any[])[0]
    expect(msg.role).toBe('tool')
    expect(msg.tool_call_id).toBe('tc1')
    expect(msg.content).toBe('result text')
  })
})

describe('parseResponse', () => {
  it('should parse basic response without tool calls', () => {
    const res = client.testParseResponse({
      model: 'test-model',
      choices: [{ message: { content: 'hello' }, finish_reason: 'stop' }],
      usage: { prompt_tokens: 10, completion_tokens: 5 }
    })
    expect(res.content).toBe('hello')
    expect(res.finishReason).toBe('stop')
    expect(res.toolCalls).toBeUndefined()
  })

  it('should parse response with tool calls', () => {
    const res = client.testParseResponse({
      model: 'test-model',
      choices: [{
        message: {
          content: null,
          tool_calls: [{
            id: 'tc1', type: 'function',
            function: { name: 'run_command', arguments: '{"command":"ls"}' }
          }]
        },
        finish_reason: 'tool_calls'
      }],
      usage: { prompt_tokens: 20, completion_tokens: 10 }
    })
    expect(res.content).toBe('')  // null → '' 兜底
    expect(res.finishReason).toBe('tool_calls')
    expect(res.toolCalls).toHaveLength(1)
    expect(res.toolCalls![0].function.name).toBe('run_command')
  })

  it('should handle missing usage gracefully', () => {
    const res = client.testParseResponse({
      model: 'm',
      choices: [{ message: { content: 'hi' }, finish_reason: 'stop' }],
      usage: undefined
    })
    expect(res.usage.promptTokens).toBe(0)
    expect(res.usage.completionTokens).toBe(0)
  })
})
