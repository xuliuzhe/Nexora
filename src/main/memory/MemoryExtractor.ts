import type { LLMClient } from '../llm/types'
import { createChildLogger } from '../logger'

const log = createChildLogger('memory-extractor')

const EXTRACT_PROMPT = `分析以下对话，提取关键事实。每个事实包含：
- content: 事实内容（简洁一句话）
- category: preference|knowledge|context|behavior|goal
- confidence: 0.0-1.0 置信度

只返回 JSON 数组，不要其他内容。

示例输出：
[
  {"content": "用户偏好深色主题", "category": "preference", "confidence": 0.9},
  {"content": "用户正在开发 React 项目", "category": "context", "confidence": 0.85}
]`

export interface ExtractedFact {
  content: string
  category: 'preference' | 'knowledge' | 'context' | 'behavior' | 'goal'
  confidence: number  // 0.0 - 1.0
}

export interface ExtractionResult {
  facts: ExtractedFact[]
  filteredFacts: ExtractedFact[]  // only those with confidence >= threshold
}

export class MemoryExtractor {
  private readonly confidenceThreshold: number
  private readonly maxFacts: number

  constructor(
    private llmClient: LLMClient,
    private options: {
      confidenceThreshold?: number  // default 0.7
      maxFacts?: number             // default 100
    } = {}
  ) {
    this.confidenceThreshold = options.confidenceThreshold ?? 0.7
    this.maxFacts = options.maxFacts ?? 100
  }

  // Extract facts from conversation messages
  async extract(messages: Array<{ role: string; content: string }>): Promise<ExtractionResult> {
    try {
      const conversationText = messages
        .map(m => `${m.role}: ${m.content}`)
        .join('\n')

      const response = await this.llmClient.chat({
        messages: [
          { role: 'system', content: EXTRACT_PROMPT },
          { role: 'user', content: conversationText }
        ],
        temperature: 0.3,
        maxTokens: 1024
      })

      const facts = this._parseFactsFromResponse(response.content)
      const filteredFacts = facts.filter(f => f.confidence >= this.confidenceThreshold)

      return { facts, filteredFacts }
    } catch (err) {
      log.warn({ err }, 'Fact extraction failed')
      return { facts: [], filteredFacts: [] }
    }
  }

  // Merge new facts into existing facts list, respecting maxFacts limit
  mergeFacts(existing: ExtractedFact[], newFacts: ExtractedFact[]): ExtractedFact[] {
    // Deduplicate by exact content match — new facts override existing on same content
    const merged = new Map<string, ExtractedFact>()

    for (const fact of existing) {
      merged.set(fact.content, fact)
    }

    for (const fact of newFacts) {
      merged.set(fact.content, fact)
    }

    // Sort by confidence descending
    const sorted = Array.from(merged.values()).sort((a, b) => b.confidence - a.confidence)

    // Respect maxFacts limit — keep highest confidence
    return sorted.slice(0, this.maxFacts)
  }

  private _parseFactsFromResponse(content: string): ExtractedFact[] {
    // Strip markdown code fences if present
    const stripped = content
      .replace(/^```(?:json)?\s*/m, '')
      .replace(/\s*```\s*$/m, '')
      .trim()

    // Try to extract JSON array
    const match = stripped.match(/\[[\s\S]*\]/)
    if (!match) {
      log.warn('No JSON array found in LLM response for fact extraction')
      return []
    }

    try {
      const raw: unknown[] = JSON.parse(match[0])
      const facts: ExtractedFact[] = []

      for (const item of raw) {
        if (typeof item !== 'object' || item === null) continue

        const obj = item as Record<string, unknown>
        const content = typeof obj['content'] === 'string' ? obj['content'].trim() : ''
        const category = this._parseCategory(obj['category'])
        const confidence = this._parseConfidence(obj['confidence'])

        if (content) {
          facts.push({ content, category, confidence })
        }
      }

      return facts
    } catch (err) {
      log.warn({ err }, 'Failed to parse facts JSON from LLM response')
      return []
    }
  }

  private _parseCategory(raw: unknown): ExtractedFact['category'] {
    const valid = new Set<string>(['preference', 'knowledge', 'context', 'behavior', 'goal'])
    if (typeof raw === 'string' && valid.has(raw)) {
      return raw as ExtractedFact['category']
    }
    return 'knowledge'
  }

  private _parseConfidence(raw: unknown): number {
    if (typeof raw === 'number') {
      return Math.min(1.0, Math.max(0.0, raw))
    }
    if (typeof raw === 'string') {
      const parsed = parseFloat(raw)
      if (!isNaN(parsed)) {
        return Math.min(1.0, Math.max(0.0, parsed))
      }
    }
    return 0.5
  }
}
