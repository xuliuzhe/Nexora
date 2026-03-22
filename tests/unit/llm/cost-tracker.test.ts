import { describe, it, expect, vi, beforeEach } from 'vitest'
import { CostTracker } from '../../../src/main/llm/CostTracker'

describe('CostTracker', () => {
  let tracker: CostTracker

  beforeEach(() => {
    tracker = new CostTracker()
  })

  it('should track records and increment count', () => {
    expect(tracker.getRecordCount()).toBe(0)

    tracker.track('claude', 'claude-3', { promptTokens: 100, completionTokens: 50 })
    expect(tracker.getRecordCount()).toBe(1)

    tracker.track('codeplan', 'gpt-4', { promptTokens: 200, completionTokens: 100 })
    expect(tracker.getRecordCount()).toBe(2)
  })

  it('should sum today tokens correctly in getTodaySummary', () => {
    tracker.track('claude', 'claude-3', { promptTokens: 100, completionTokens: 50 })
    tracker.track('claude', 'claude-3', { promptTokens: 200, completionTokens: 100 })
    tracker.track('codeplan', 'gpt-4', { promptTokens: 300, completionTokens: 150 })

    const summary = tracker.getTodaySummary()

    expect(summary.totalPromptTokens).toBe(600)
    expect(summary.totalCompletionTokens).toBe(300)
  })

  it('should group by provider correctly', () => {
    tracker.track('claude', 'claude-3', { promptTokens: 100, completionTokens: 50 })
    tracker.track('claude', 'claude-3', { promptTokens: 200, completionTokens: 100 })
    tracker.track('codeplan', 'gpt-4', { promptTokens: 300, completionTokens: 150 })

    const summary = tracker.getTodaySummary()

    expect(summary.byProvider['claude']).toEqual({ promptTokens: 300, completionTokens: 150 })
    expect(summary.byProvider['codeplan']).toEqual({ promptTokens: 300, completionTokens: 150 })
  })

  it('should return empty summary when no records exist', () => {
    const summary = tracker.getTodaySummary()
    expect(summary.totalPromptTokens).toBe(0)
    expect(summary.totalCompletionTokens).toBe(0)
    expect(summary.byProvider).toEqual({})
  })

  it('should not include records from yesterday', () => {
    // Manually push a record with an old timestamp
    const yesterday = Date.now() - 2 * 24 * 60 * 60 * 1000
    ;(tracker as any).records.push({
      provider: 'claude',
      model: 'claude-3',
      usage: { promptTokens: 999, completionTokens: 999 },
      timestamp: yesterday
    })

    tracker.track('claude', 'claude-3', { promptTokens: 10, completionTokens: 5 })

    const summary = tracker.getTodaySummary()
    expect(summary.totalPromptTokens).toBe(10)
    expect(summary.totalCompletionTokens).toBe(5)
  })
})
