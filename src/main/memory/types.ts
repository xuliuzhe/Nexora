export interface Memory {
  id: string
  userId: string
  workspaceId?: string
  category: 'summary' | 'preference' | 'knowledge' | 'experience'
  content: string
  keywords: string
  sourceConversationId?: string
  importance: number
  accessCount: number
  createdAt: string
  updatedAt: string
}

export interface MemorySearchResult {
  memory: Memory
  relevance: number
}
