import type { Memory, MemorySearchResult } from './types'
import type { createMemoryRepo } from '../database/repositories/memoryRepo'
import { createChildLogger } from '../logger'

const log = createChildLogger('long-term-memory')

type MemoryRepo = ReturnType<typeof createMemoryRepo>

export class LongTermMemory {
  constructor(private repo: MemoryRepo) {}

  async store(data: {
    userId: string; workspaceId?: string; category: string; content: string;
    keywords: string; importance: number; sourceConversationId?: string
  }): Promise<Memory> {
    const memory = data.workspaceId
      ? this.repo.createInWorkspace({
          userId: data.userId,
          workspaceId: data.workspaceId,
          category: data.category,
          content: data.content,
          keywords: data.keywords,
          importance: data.importance,
          sourceConversationId: data.sourceConversationId
        })
      : this.repo.create({
          userId: data.userId,
          category: data.category,
          content: data.content,
          keywords: data.keywords,
          importance: data.importance,
          sourceConversationId: data.sourceConversationId
        })
    log.info({ userId: data.userId, workspaceId: data.workspaceId, category: data.category }, 'Memory stored')
    return memory as unknown as Memory
  }

  async search(userId: string, query: string, limit = 5, workspaceId?: string): Promise<MemorySearchResult[]> {
    if (!query.trim()) {
      const items = workspaceId
        ? this.repo.getByWorkspace(workspaceId)
        : this.repo.getByUserId(userId)
      return items
        .slice(0, limit)
        .map(m => ({ memory: m as unknown as Memory, relevance: (m as any).importance / 10 }))
    }

    try {
      const results = workspaceId
        ? this.repo.searchInWorkspace(workspaceId, query, limit)
        : this.repo.search(userId, query, limit)
      return results.map((m, i) => ({
        memory: m as unknown as Memory,
        relevance: 1 - (i * 0.1)
      }))
    } catch (err) {
      log.warn({ err, query }, 'FTS5 search failed, falling back to basic search')
      const items = workspaceId
        ? this.repo.getByWorkspace(workspaceId)
        : this.repo.getByUserId(userId)
      return items
        .slice(0, limit)
        .map(m => ({ memory: m as unknown as Memory, relevance: (m as any).importance / 10 }))
    }
  }
}
