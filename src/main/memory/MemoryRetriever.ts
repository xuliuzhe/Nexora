import type { LongTermMemory } from './LongTermMemory'
import type { ShortTermMemory } from './ShortTermMemory'
import type { AgentMemory } from './AgentMemory'

export class MemoryRetriever {
  constructor(
    private shortTerm: ShortTermMemory,
    private longTerm: LongTermMemory,
    private agentMemory?: AgentMemory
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

  async getFullContext(
    userId: string,
    agentName: string,
    query: string,
    workspaceId?: string
  ): Promise<{
    shortTerm: string[]
    agentMemory: string
    longTerm: string[]
  }> {
    // 1. 获取最近短期消息
    const shortTerm = this.shortTerm.getRecentMessages(5)
      .map(m => `[${m.role}] ${m.content}`)

    // 2. 获取 agent 级记忆文本
    const agentMemoryText = this.agentMemory
      ? this.agentMemory.buildInjectionText(agentName, workspaceId ?? '', 2000)
      : ''

    // 3. 获取相关长期记忆
    const longTermResults = await this.longTerm.search(userId, query, 3, workspaceId)
    const longTerm = longTermResults.map(r =>
      `[记忆-${r.memory.category}] ${r.memory.content}`
    )

    return { shortTerm, agentMemory: agentMemoryText, longTerm }
  }
}
