import type Database from 'better-sqlite3'
import { randomUUID } from 'crypto'

export interface Memory {
  id: string
  user_id: string
  workspace_id: string | null
  category: 'summary' | 'preference' | 'knowledge' | 'experience'
  content: string
  keywords: string
  source_conversation_id: string | null
  importance: number
  access_count: number
  created_at: string
  updated_at: string
}

export function createMemoryRepo(db: Database.Database) {
  return {
    create(data: {
      userId: string; category: string; content: string;
      keywords: string; importance: number; sourceConversationId?: string
    }): Memory {
      const id = randomUUID()
      db.prepare(`
        INSERT INTO memories (id, user_id, category, content, keywords, importance, source_conversation_id)
        VALUES (?, ?, ?, ?, ?, ?, ?)
      `).run(id, data.userId, data.category, data.content, data.keywords, data.importance, data.sourceConversationId ?? null)
      const row = this.getById(id)
      if (!row) throw new Error(`Insert succeeded but row ${id} not found`)
      return row
    },
    getById(id: string): Memory | undefined {
      return db.prepare('SELECT * FROM memories WHERE id = ?').get(id) as Memory | undefined
    },
    getByUserId(userId: string, category?: string): Memory[] {
      if (category) {
        return db.prepare('SELECT * FROM memories WHERE user_id = ? AND category = ? ORDER BY importance DESC, updated_at DESC')
          .all(userId, category) as Memory[]
      }
      return db.prepare('SELECT * FROM memories WHERE user_id = ? ORDER BY importance DESC, updated_at DESC')
        .all(userId) as Memory[]
    },
    /** FTS5 full-text search */
    search(userId: string, query: string, limit = 5): Memory[] {
      // Sanitize FTS5 query: wrap each token in double quotes to prevent syntax injection
      const sanitized = query
        .replace(/"/g, '')  // Remove double quotes
        .split(/\s+/)       // Split into tokens
        .filter(Boolean)     // Remove empty
        .map(token => `"${token}"`)  // Wrap each in quotes
        .join(' ')           // Join with implicit AND

      if (!sanitized) return []

      return db.prepare(`
        SELECT m.* FROM memories m
        JOIN memories_fts fts ON m.rowid = fts.rowid
        WHERE fts.memories_fts MATCH ?
          AND m.user_id = ?
        ORDER BY rank, m.importance DESC
        LIMIT ?
      `).all(sanitized, userId, limit) as Memory[]
    },
    incrementAccess(id: string): void {
      db.prepare(`UPDATE memories SET access_count = access_count + 1, updated_at = datetime('now') WHERE id = ?`).run(id)
    },
    delete(id: string): void {
      db.prepare('DELETE FROM memories WHERE id = ?').run(id)
    },
    countByUser(userId: string): number {
      return (db.prepare('SELECT COUNT(*) as cnt FROM memories WHERE user_id = ?').get(userId) as { cnt: number }).cnt
    },

    // --- Workspace-scoped methods ---
    createInWorkspace(data: {
      userId: string; workspaceId: string; category: string; content: string;
      keywords: string; importance: number; sourceConversationId?: string
    }): Memory {
      const id = randomUUID()
      db.prepare(`
        INSERT INTO memories (id, user_id, workspace_id, category, content, keywords, importance, source_conversation_id)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      `).run(id, data.userId, data.workspaceId, data.category, data.content, data.keywords, data.importance, data.sourceConversationId ?? null)
      const row = this.getById(id)
      if (!row) throw new Error(`Insert succeeded but row ${id} not found`)
      return row
    },
    getByWorkspace(workspaceId: string, category?: string): Memory[] {
      if (category) {
        return db.prepare('SELECT * FROM memories WHERE workspace_id = ? AND category = ? ORDER BY importance DESC, updated_at DESC')
          .all(workspaceId, category) as Memory[]
      }
      return db.prepare('SELECT * FROM memories WHERE workspace_id = ? ORDER BY importance DESC, updated_at DESC')
        .all(workspaceId) as Memory[]
    },
    searchInWorkspace(workspaceId: string, query: string, limit = 5): Memory[] {
      const sanitized = query
        .replace(/"/g, '')
        .split(/\s+/)
        .filter(Boolean)
        .map(token => `"${token}"`)
        .join(' ')
      if (!sanitized) return []
      return db.prepare(`
        SELECT m.* FROM memories m
        JOIN memories_fts fts ON m.rowid = fts.rowid
        WHERE fts.memories_fts MATCH ?
          AND m.workspace_id = ?
        ORDER BY rank, m.importance DESC
        LIMIT ?
      `).all(sanitized, workspaceId, limit) as Memory[]
    },
    countByWorkspace(workspaceId: string): number {
      return (db.prepare('SELECT COUNT(*) as cnt FROM memories WHERE workspace_id = ?').get(workspaceId) as { cnt: number }).cnt
    }
  }
}
