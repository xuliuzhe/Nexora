import { describe, it, expect, vi } from 'vitest'
import { IntentClassifier } from '../../../src/main/agent/IntentClassifier'

describe('IntentClassifier', () => {
  const mockClient = {
    provider: 'test' as const,
    chat: vi.fn(),
    chatStream: vi.fn()
  }

  it('should classify simple greeting as quick_answer', async () => {
    mockClient.chat.mockResolvedValue({
      content: '{"type":"quick_answer","confidence":0.95,"reasoning":"simple greeting"}',
      model: 'test', usage: { promptTokens: 0, completionTokens: 0 }, finishReason: 'stop'
    })

    const classifier = new IntentClassifier(mockClient, 'coding: 编码')
    const result = await classifier.classify('你好')
    expect(result.type).toBe('quick_answer')
    expect(result.confidence).toBe(0.95)
  })

  it('should classify code request as single_agent', async () => {
    mockClient.chat.mockResolvedValue({
      content: '{"type":"single_agent","agentName":"coding","confidence":0.9,"reasoning":"code task"}',
      model: 'test', usage: { promptTokens: 0, completionTokens: 0 }, finishReason: 'stop'
    })

    const classifier = new IntentClassifier(mockClient, 'coding: 编码')
    const result = await classifier.classify('帮我写一个 Python 排序算法')
    expect(result.type).toBe('single_agent')
    expect(result.agentName).toBe('coding')
  })

  it('should fallback to single_agent on parse error', async () => {
    mockClient.chat.mockResolvedValue({
      content: 'invalid json',
      model: 'test', usage: { promptTokens: 0, completionTokens: 0 }, finishReason: 'stop'
    })

    const classifier = new IntentClassifier(mockClient, '')
    const result = await classifier.classify('test')
    expect(result.type).toBe('single_agent')
    expect(result.confidence).toBe(0.5)
  })

  it('should fallback to single_agent on network error', async () => {
    mockClient.chat.mockRejectedValue(new Error('Network error'))

    const classifier = new IntentClassifier(mockClient, '')
    const result = await classifier.classify('test')
    expect(result.type).toBe('single_agent')
    expect(result.confidence).toBe(0.5)
  })

  it('should inject agent descriptions into prompt', async () => {
    mockClient.chat.mockResolvedValue({
      content: '{"type":"quick_answer","confidence":0.9,"reasoning":"test"}',
      model: 'test', usage: { promptTokens: 0, completionTokens: 0 }, finishReason: 'stop'
    })

    const classifier = new IntentClassifier(mockClient, '- coding: 编码\n- research: 调研')
    await classifier.classify('test')

    const systemMsg = mockClient.chat.mock.calls[mockClient.chat.mock.calls.length - 1][0].messages[0].content
    expect(systemMsg).toContain('- coding: 编码')
    expect(systemMsg).toContain('- research: 调研')
  })

  it('should extract JSON from surrounding text', async () => {
    mockClient.chat.mockResolvedValue({
      content: 'Based on analysis:\n{"type":"multi_agent","confidence":0.8,"reasoning":"complex task"}\nEnd.',
      model: 'test', usage: { promptTokens: 0, completionTokens: 0 }, finishReason: 'stop'
    })

    const classifier = new IntentClassifier(mockClient, '')
    const result = await classifier.classify('complex task')
    expect(result.type).toBe('multi_agent')
  })
})
