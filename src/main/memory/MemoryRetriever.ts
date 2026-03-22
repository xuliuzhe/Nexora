import type { LongTermMemory } from './LongTermMemory'
import type { ShortTermMemory } from './ShortTermMemory'

export class MemoryRetriever {
  constructor(
    private shortTerm: ShortTermMemory,
    private longTerm: LongTermMemory
  ) {}

  async getRelevantContext(userId: string, query: string, workspaceId?: string): Promise<string[]> {
    const recentMessages = this.shortTerm.getRecentMessages(5)
      .map(m => `[${m.role}] ${m.content}`)

    const longTermResults = await this.longTerm.search(userId, query, 3, workspaceId)
    const longTermContext = longTermResults.map(r =>
      `[记忆-${r.memory.category}] ${r.memory.content}`
    )

    return [...longTermContext, ...recentMessages]
  }
}
