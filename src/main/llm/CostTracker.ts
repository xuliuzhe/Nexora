import type { TokenUsage } from './types'
import { createChildLogger } from '../logger'

const log = createChildLogger('cost')

interface CostRecord {
  provider: string
  model: string
  usage: TokenUsage
  timestamp: number
}

export class CostTracker {
  private records: CostRecord[] = []

  track(provider: string, model: string, usage: TokenUsage): void {
    this.records.push({ provider, model, usage, timestamp: Date.now() })
    log.debug({ provider, model, ...usage }, 'Token usage tracked')
  }

  getTodaySummary(): { totalPromptTokens: number; totalCompletionTokens: number; byProvider: Record<string, TokenUsage> } {
    const today = new Date().setHours(0, 0, 0, 0)
    const todayRecords = this.records.filter(r => r.timestamp >= today)
    const byProvider: Record<string, TokenUsage> = {}
    let totalPrompt = 0, totalCompletion = 0

    for (const r of todayRecords) {
      totalPrompt += r.usage.promptTokens
      totalCompletion += r.usage.completionTokens
      if (!byProvider[r.provider]) byProvider[r.provider] = { promptTokens: 0, completionTokens: 0 }
      byProvider[r.provider].promptTokens += r.usage.promptTokens
      byProvider[r.provider].completionTokens += r.usage.completionTokens
    }

    return { totalPromptTokens: totalPrompt, totalCompletionTokens: totalCompletion, byProvider }
  }

  getRecordCount(): number {
    return this.records.length
  }
}
