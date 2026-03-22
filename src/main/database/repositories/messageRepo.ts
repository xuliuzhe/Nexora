import type Database from 'better-sqlite3'
import { randomUUID } from 'crypto'

export interface Message {
  id: string
  conversation_id: string
  role: 'user' | 'assistant' | 'system' | 'agent'
  content: string
  agent_name: string | null
  metadata: string
  created_at: string
}

export function createMessageRepo(db: Database.Database) {
  return {
    create(data: { conversationId: string; role: string; content: string; agentName?: string; metadata?: string }): Message {
      const id = randomUUID()
      db.prepare('INSERT INTO messages (id, conversation_id, role, content, agent_name, metadata) VALUES (?, ?, ?, ?, ?, ?)')
        .run(id, data.conversationId, data.role, data.content, data.agentName ?? null, data.metadata ?? '{}')
      const row = this.getById(id)
      if (!row) throw new Error(`Insert succeeded but row ${id} not found`)
      return row
    },
    getById(id: string): Message | undefined {
      return db.prepare('SELECT * FROM messages WHERE id = ?').get(id) as Message | undefined
    },
    getByConversation(conversationId: string): Message[] {
      return db.prepare('SELECT * FROM messages WHERE conversation_id = ? ORDER BY created_at')
        .all(conversationId) as Message[]
    },
    getRecent(conversationId: string, limit = 20): Message[] {
      return db.prepare('SELECT * FROM messages WHERE conversation_id = ? ORDER BY created_at DESC LIMIT ?')
        .all(conversationId, limit) as Message[]
    }
  }
}
