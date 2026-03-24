import type Database from 'better-sqlite3'

export interface AgentMemoryEntry {
  id: number
  agentName: string
  workspaceId: string
  content: string
  category: 'peer_pattern' | 'subordinate' | 'skill' | 'general'
  confidence: number
  createdAt: string
  updatedAt: string
}

interface AgentMemoryRow {
  id: number
  agent_name: string
  workspace_id: string
  content: string
  category: string | null
  confidence: number
  created_at: string
  updated_at: string
}

function rowToEntry(row: AgentMemoryRow): AgentMemoryEntry {
  return {
    id: row.id,
    agentName: row.agent_name,
    workspaceId: row.workspace_id,
    content: row.content,
    category: (row.category as AgentMemoryEntry['category']) ?? 'general',
    confidence: row.confidence,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  }
}

export class AgentMemory {
  constructor(private db: Database.Database) {}

  /**
   * Store a memory for an agent.
   */
  store(entry: {
    agentName: string
    workspaceId: string
    content: string
    category?: string
    confidence?: number
  }): AgentMemoryEntry {
    const category = entry.category ?? 'general'
    const confidence = entry.confidence ?? 0.8

    const result = this.db
      .prepare(
        `INSERT INTO agent_memories (agent_name, workspace_id, content, category, confidence)
         VALUES (?, ?, ?, ?, ?)`
      )
      .run(entry.agentName, entry.workspaceId, entry.content, category, confidence)

    const row = this.db
      .prepare('SELECT * FROM agent_memories WHERE id = ?')
      .get(result.lastInsertRowid) as AgentMemoryRow

    return rowToEntry(row)
  }

  /**
   * Get memories for a specific agent, ordered by most recent first.
   */
  getForAgent(agentName: string, workspaceId: string, limit = 50): AgentMemoryEntry[] {
    const rows = this.db
      .prepare(
        `SELECT * FROM agent_memories
         WHERE agent_name = ? AND workspace_id = ?
         ORDER BY updated_at DESC, id DESC
         LIMIT ?`
      )
      .all(agentName, workspaceId, limit) as AgentMemoryRow[]

    return rows.map(rowToEntry)
  }

  /**
   * Search memories by content using a LIKE query.
   */
  search(agentName: string, workspaceId: string, query: string, limit = 20): AgentMemoryEntry[] {
    if (!query.trim()) return []

    const pattern = `%${query}%`
    const rows = this.db
      .prepare(
        `SELECT * FROM agent_memories
         WHERE agent_name = ? AND workspace_id = ? AND content LIKE ?
         ORDER BY confidence DESC, updated_at DESC
         LIMIT ?`
      )
      .all(agentName, workspaceId, pattern, limit) as AgentMemoryRow[]

    return rows.map(rowToEntry)
  }

  /**
   * Delete a specific memory by id.
   */
  delete(id: number): void {
    this.db.prepare('DELETE FROM agent_memories WHERE id = ?').run(id)
  }

  /**
   * Delete all memories for a given agent in a workspace.
   */
  deleteAllForAgent(agentName: string, workspaceId: string): void {
    this.db
      .prepare('DELETE FROM agent_memories WHERE agent_name = ? AND workspace_id = ?')
      .run(agentName, workspaceId)
  }

  /**
   * Get the number of memories stored for a specific agent.
   */
  count(agentName: string, workspaceId: string): number {
    const row = this.db
      .prepare(
        'SELECT COUNT(*) as cnt FROM agent_memories WHERE agent_name = ? AND workspace_id = ?'
      )
      .get(agentName, workspaceId) as { cnt: number }
    return row.cnt
  }

  /**
   * Build a text block of agent memories suitable for injection into a system prompt.
   * Retrieves recent memories and formats them as bullet lines, truncated to maxChars.
   */
  buildInjectionText(agentName: string, workspaceId: string, maxChars = 2000): string {
    if (maxChars <= 0) return ''

    const memories = this.getForAgent(agentName, workspaceId, 100)
    if (memories.length === 0) return ''

    const lines: string[] = []
    let totalChars = 0

    for (const mem of memories) {
      const line = `- ${mem.content}`
      // +1 for the newline separator between lines
      const needed = line.length + (lines.length > 0 ? 1 : 0)
      if (totalChars + needed > maxChars) break
      lines.push(line)
      totalChars += needed
    }

    return lines.join('\n')
  }
}
