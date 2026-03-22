import type Database from 'better-sqlite3'
import { randomUUID } from 'crypto'

export interface Conversation {
  id: string
  user_id: string
  workspace_id: string | null
  title: string
  status: 'active' | 'archived' | 'deleted'
  created_at: string
  updated_at: string
}

export function createConversationRepo(db: Database.Database) {
  return {
    create(userId: string, title = ''): Conversation {
      const id = randomUUID()
      db.prepare('INSERT INTO conversations (id, user_id, title) VALUES (?, ?, ?)').run(id, userId, title)
      const row = this.getById(id)
      if (!row) throw new Error(`Insert succeeded but row ${id} not found`)
      return row
    },
    getById(id: string): Conversation | undefined {
      return db.prepare('SELECT * FROM conversations WHERE id = ?').get(id) as Conversation | undefined
    },
    getByUserId(userId: string): Conversation[] {
      return db.prepare('SELECT * FROM conversations WHERE user_id = ? AND status != ? ORDER BY updated_at DESC')
        .all(userId, 'deleted') as Conversation[]
    },
    updateTitle(id: string, title: string): void {
      db.prepare(`UPDATE conversations SET title = ?, updated_at = datetime('now') WHERE id = ?`).run(title, id)
    },
    archive(id: string): void {
      db.prepare(`UPDATE conversations SET status = ?, updated_at = datetime('now') WHERE id = ?`).run('archived', id)
    },
    delete(id: string): void {
      db.prepare('DELETE FROM conversations WHERE id = ?').run(id)
    },

    // --- Workspace-scoped methods ---
    createInWorkspace(userId: string, workspaceId: string, title = ''): Conversation {
      const id = randomUUID()
      db.prepare('INSERT INTO conversations (id, user_id, workspace_id, title) VALUES (?, ?, ?, ?)').run(id, userId, workspaceId, title)
      const row = this.getById(id)
      if (!row) throw new Error(`Insert succeeded but row ${id} not found`)
      return row
    },
    getByWorkspace(workspaceId: string): Conversation[] {
      return db.prepare("SELECT * FROM conversations WHERE workspace_id = ? AND status != 'deleted' ORDER BY updated_at DESC")
        .all(workspaceId) as Conversation[]
    }
  }
}
