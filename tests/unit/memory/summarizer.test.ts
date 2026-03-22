import { describe, it, expect, vi } from 'vitest'
import { MemorySummarizer } from '../../../src/main/memory/MemorySummarizer'

describe('MemorySummarizer', () => {
  const mockClient = {
    provider: 'test' as const,
    chat: vi.fn(),
    chatStream: vi.fn()
  }

  it('should summarize task result into structured memory', async () => {
    mockClient.chat.mockResolvedValue({
      content: '{"category":"knowledge","content":"React 19 支持 Server Components","keywords":"React,Server Components","importance":8}',
      model: 'test', usage: { promptTokens: 0, completionTokens: 0 }, finishReason: 'stop'
    })

    const summarizer = new MemorySummarizer(mockClient)
    const result = await summarizer.summarizeTaskResult('Full output about React 19...', 'Research React 19')
    expect(result.category).toBe('knowledge')
    expect(result.importance).toBe(8)
  })

  it('should fallback on parse error', async () => {
    mockClient.chat.mockResolvedValue({
      content: 'invalid json output',
      model: 'test', usage: { promptTokens: 0, completionTokens: 0 }, finishReason: 'stop'
    })

    const summarizer = new MemorySummarizer(mockClient)
    const result = await summarizer.summarizeTaskResult('some output', 'task')
    expect(result.category).toBe('summary')
    expect(result.importance).toBe(5)
  })

  it('should clamp importance to 1-10 range', async () => {
    mockClient.chat.mockResolvedValue({
      content: '{"category":"knowledge","content":"test","keywords":"test","importance":99}',
      model: 'test', usage: { promptTokens: 0, completionTokens: 0 }, finishReason: 'stop'
    })

    const summarizer = new MemorySummarizer(mockClient)
    const result = await summarizer.summarizeTaskResult('output', 'task')
    expect(result.importance).toBe(10)
  })

  it('should compress memories', async () => {
    mockClient.chat.mockResolvedValue({
      content: 'Compressed memory content',
      model: 'test', usage: { promptTokens: 0, completionTokens: 0 }, finishReason: 'stop'
    })

    const summarizer = new MemorySummarizer(mockClient)
    const result = await summarizer.compressMemories(['memory 1', 'memory 2'])
    expect(result).toBe('Compressed memory content')
  })
})
