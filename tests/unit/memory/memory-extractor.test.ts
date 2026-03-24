import { describe, it, expect, vi, beforeEach } from 'vitest'
import { MemoryExtractor } from '../../../src/main/memory/MemoryExtractor'
import type { LLMClient, LLMResponse } from '../../../src/main/llm/types'

const makeResponse = (content: string): LLMResponse => ({
  content,
  model: 'test-model',
  usage: { promptTokens: 10, completionTokens: 20 },
  finishReason: 'stop'
})

const mockClient: LLMClient = {
  provider: 'test',
  chat: vi.fn(),
  chatStream: vi.fn()
}

beforeEach(() => {
  vi.clearAllMocks()
})

describe('MemoryExtractor', () => {
  describe('extract()', () => {
    it('should extract facts from a conversation', async () => {
      vi.mocked(mockClient.chat).mockResolvedValue(makeResponse(
        '[{"content":"用户偏好深色主题","category":"preference","confidence":0.9},' +
        '{"content":"用户正在开发 React 项目","category":"context","confidence":0.85}]'
      ))

      const extractor = new MemoryExtractor(mockClient)
      const result = await extractor.extract([
        { role: 'user', content: '我喜欢用深色主题' },
        { role: 'assistant', content: '好的，我会记住您的偏好。' }
      ])

      expect(result.facts).toHaveLength(2)
      expect(result.facts[0]).toMatchObject({
        content: '用户偏好深色主题',
        category: 'preference',
        confidence: 0.9
      })
      expect(result.facts[1]).toMatchObject({
        content: '用户正在开发 React 项目',
        category: 'context',
        confidence: 0.85
      })
    })

    it('should filter facts below confidence threshold (default 0.7)', async () => {
      vi.mocked(mockClient.chat).mockResolvedValue(makeResponse(
        '[{"content":"高置信度事实","category":"knowledge","confidence":0.8},' +
        '{"content":"低置信度事实","category":"context","confidence":0.5},' +
        '{"content":"恰好在阈值上","category":"behavior","confidence":0.7}]'
      ))

      const extractor = new MemoryExtractor(mockClient)
      const result = await extractor.extract([{ role: 'user', content: 'test' }])

      expect(result.facts).toHaveLength(3)
      expect(result.filteredFacts).toHaveLength(2)
      expect(result.filteredFacts.map(f => f.content)).toContain('高置信度事实')
      expect(result.filteredFacts.map(f => f.content)).toContain('恰好在阈值上')
      expect(result.filteredFacts.map(f => f.content)).not.toContain('低置信度事实')
    })

    it('should respect custom confidence threshold', async () => {
      vi.mocked(mockClient.chat).mockResolvedValue(makeResponse(
        '[{"content":"fact A","category":"knowledge","confidence":0.6},' +
        '{"content":"fact B","category":"knowledge","confidence":0.4}]'
      ))

      const extractor = new MemoryExtractor(mockClient, { confidenceThreshold: 0.5 })
      const result = await extractor.extract([{ role: 'user', content: 'test' }])

      expect(result.filteredFacts).toHaveLength(1)
      expect(result.filteredFacts[0].content).toBe('fact A')
    })

    it('should handle markdown-wrapped JSON response', async () => {
      vi.mocked(mockClient.chat).mockResolvedValue(makeResponse(
        '```json\n[{"content":"用户使用 TypeScript","category":"knowledge","confidence":0.95}]\n```'
      ))

      const extractor = new MemoryExtractor(mockClient)
      const result = await extractor.extract([{ role: 'user', content: 'test' }])

      expect(result.facts).toHaveLength(1)
      expect(result.facts[0].content).toBe('用户使用 TypeScript')
    })

    it('should return empty arrays on invalid JSON response', async () => {
      vi.mocked(mockClient.chat).mockResolvedValue(makeResponse('This is not JSON at all.'))

      const extractor = new MemoryExtractor(mockClient)
      const result = await extractor.extract([{ role: 'user', content: 'test' }])

      expect(result.facts).toHaveLength(0)
      expect(result.filteredFacts).toHaveLength(0)
    })

    it('should return empty arrays when LLM call throws', async () => {
      vi.mocked(mockClient.chat).mockRejectedValue(new Error('Network error'))

      const extractor = new MemoryExtractor(mockClient)
      const result = await extractor.extract([{ role: 'user', content: 'test' }])

      expect(result.facts).toHaveLength(0)
      expect(result.filteredFacts).toHaveLength(0)
    })

    it('should default unknown categories to knowledge', async () => {
      vi.mocked(mockClient.chat).mockResolvedValue(makeResponse(
        '[{"content":"some fact","category":"unknown_type","confidence":0.8}]'
      ))

      const extractor = new MemoryExtractor(mockClient)
      const result = await extractor.extract([{ role: 'user', content: 'test' }])

      expect(result.facts[0].category).toBe('knowledge')
    })

    it('should default missing confidence to 0.5', async () => {
      vi.mocked(mockClient.chat).mockResolvedValue(makeResponse(
        '[{"content":"some fact","category":"context"}]'
      ))

      const extractor = new MemoryExtractor(mockClient)
      const result = await extractor.extract([{ role: 'user', content: 'test' }])

      expect(result.facts[0].confidence).toBe(0.5)
    })

    it('should clamp confidence values to [0, 1] range', async () => {
      vi.mocked(mockClient.chat).mockResolvedValue(makeResponse(
        '[{"content":"overconfident","category":"knowledge","confidence":1.5},' +
        '{"content":"negative","category":"knowledge","confidence":-0.2}]'
      ))

      const extractor = new MemoryExtractor(mockClient)
      const result = await extractor.extract([{ role: 'user', content: 'test' }])

      expect(result.facts[0].confidence).toBe(1.0)
      expect(result.facts[1].confidence).toBe(0.0)
    })

    it('should skip items without content', async () => {
      vi.mocked(mockClient.chat).mockResolvedValue(makeResponse(
        '[{"content":"","category":"knowledge","confidence":0.9},' +
        '{"content":"valid fact","category":"knowledge","confidence":0.8}]'
      ))

      const extractor = new MemoryExtractor(mockClient)
      const result = await extractor.extract([{ role: 'user', content: 'test' }])

      expect(result.facts).toHaveLength(1)
      expect(result.facts[0].content).toBe('valid fact')
    })

    it('should send correct messages to LLM', async () => {
      vi.mocked(mockClient.chat).mockResolvedValue(makeResponse('[]'))

      const extractor = new MemoryExtractor(mockClient)
      await extractor.extract([
        { role: 'user', content: 'Hello' },
        { role: 'assistant', content: 'Hi there' }
      ])

      expect(mockClient.chat).toHaveBeenCalledOnce()
      const call = vi.mocked(mockClient.chat).mock.calls[0][0]
      expect(call.messages[0].role).toBe('system')
      expect(call.messages[1].role).toBe('user')
      expect(call.messages[1].content).toContain('user: Hello')
      expect(call.messages[1].content).toContain('assistant: Hi there')
      expect(call.temperature).toBe(0.3)
    })
  })

  describe('mergeFacts()', () => {
    const extractor = new MemoryExtractor(mockClient)

    it('should merge two fact lists without duplicates', () => {
      const existing = [
        { content: 'fact A', category: 'knowledge' as const, confidence: 0.8 },
        { content: 'fact B', category: 'preference' as const, confidence: 0.7 }
      ]
      const newFacts = [
        { content: 'fact C', category: 'context' as const, confidence: 0.9 }
      ]

      const merged = extractor.mergeFacts(existing, newFacts)
      expect(merged).toHaveLength(3)
    })

    it('should deduplicate by exact content match, new fact wins', () => {
      const existing = [
        { content: 'shared fact', category: 'knowledge' as const, confidence: 0.6 }
      ]
      const newFacts = [
        { content: 'shared fact', category: 'preference' as const, confidence: 0.9 }
      ]

      const merged = extractor.mergeFacts(existing, newFacts)
      expect(merged).toHaveLength(1)
      expect(merged[0].confidence).toBe(0.9)
      expect(merged[0].category).toBe('preference')
    })

    it('should sort merged result by confidence descending', () => {
      const existing = [
        { content: 'low', category: 'knowledge' as const, confidence: 0.4 },
        { content: 'high', category: 'knowledge' as const, confidence: 0.9 }
      ]
      const newFacts = [
        { content: 'mid', category: 'context' as const, confidence: 0.7 }
      ]

      const merged = extractor.mergeFacts(existing, newFacts)
      expect(merged[0].confidence).toBe(0.9)
      expect(merged[1].confidence).toBe(0.7)
      expect(merged[2].confidence).toBe(0.4)
    })

    it('should respect maxFacts limit by removing lowest confidence facts', () => {
      const extractor2 = new MemoryExtractor(mockClient, { maxFacts: 3 })

      const existing = [
        { content: 'A', category: 'knowledge' as const, confidence: 0.9 },
        { content: 'B', category: 'knowledge' as const, confidence: 0.8 },
        { content: 'C', category: 'knowledge' as const, confidence: 0.7 }
      ]
      const newFacts = [
        { content: 'D', category: 'knowledge' as const, confidence: 0.95 }
      ]

      const merged = extractor2.mergeFacts(existing, newFacts)
      expect(merged).toHaveLength(3)
      // Lowest (C with 0.7) should be dropped
      expect(merged.map(f => f.content)).not.toContain('C')
      expect(merged.map(f => f.content)).toContain('D')
    })

    it('should handle empty existing list', () => {
      const newFacts = [
        { content: 'new fact', category: 'goal' as const, confidence: 0.85 }
      ]

      const merged = extractor.mergeFacts([], newFacts)
      expect(merged).toHaveLength(1)
      expect(merged[0].content).toBe('new fact')
    })

    it('should handle empty newFacts list', () => {
      const existing = [
        { content: 'existing fact', category: 'behavior' as const, confidence: 0.75 }
      ]

      const merged = extractor.mergeFacts(existing, [])
      expect(merged).toHaveLength(1)
      expect(merged[0].content).toBe('existing fact')
    })

    it('should handle both lists empty', () => {
      const merged = extractor.mergeFacts([], [])
      expect(merged).toHaveLength(0)
    })
  })
})
