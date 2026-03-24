import type Database from 'better-sqlite3'
import { randomUUID } from 'crypto'

export interface Workspace {
  id: string
  user_id: string
  name: string
  description: string
  is_default: 0 | 1
  created_at: string
  updated_at: string
}

export function createWorkspaceRepo(db: Database.Database) {
  return {
    create(userId: string, name: string, description = '', isDefault = false): Workspace {
      const id = randomUUID()
      db.prepare(`
        INSERT INTO workspaces (id, user_id, name, description, is_default)
        VALUES (?, ?, ?, ?, ?)
      `).run(id, userId, name, description, isDefault ? 1 : 0)
      const row = this.getById(id)
      if (!row) throw new Error(`Insert succeeded but row ${id} not found`)
      return row
    },

    getById(id: string): Workspace | undefined {
      return db.prepare('SELECT * FROM workspaces WHERE id = ?').get(id) as Workspace | undefined
    },

    getByUserId(userId: string): Workspace[] {
      return db.prepare('SELECT * FROM workspaces WHERE user_id = ? ORDER BY is_default DESC, created_at')
        .all(userId) as Workspace[]
    },

    getDefaultForUser(userId: string): Workspace | undefined {
      return db.prepare('SELECT * FROM workspaces WHERE user_id = ? AND is_default = 1')
        .get(userId) as Workspace | undefined
    },

    update(id: string, data: Partial<{ name: string; description: string }>): void {
      const fields: string[] = []
      const values: unknown[] = []
      if (data.name !== undefined) { fields.push('name = ?'); values.push(data.name) }
      if (data.description !== undefined) { fields.push('description = ?'); values.push(data.description) }
      if (fields.length === 0) return
      fields.push("updated_at = datetime('now')")
      values.push(id)
      db.prepare(`UPDATE workspaces SET ${fields.join(', ')} WHERE id = ?`).run(...values)
    },

    delete(id: string): { success: boolean; error?: string } {
      const ws = this.getById(id)
      if (!ws) return { success: false, error: '工作区不存在' }
      if (ws.is_default) return { success: false, error: '不能删除默认工作区' }
      db.prepare('DELETE FROM workspaces WHERE id = ?').run(id)
      return { success: true }
    },

    /** Get stats for a workspace: conversation count, memory count, task count */
    getStats(workspaceId: string): { conversations: number; memories: number; tasks: number } {
      const conversations = (db.prepare(
        "SELECT COUNT(*) as cnt FROM conversations WHERE workspace_id = ? AND status != 'deleted'"
      ).get(workspaceId) as { cnt: number }).cnt
      const memories = (db.prepare(
        'SELECT COUNT(*) as cnt FROM memories WHERE workspace_id = ?'
      ).get(workspaceId) as { cnt: number }).cnt
      const tasks = (db.prepare(
        'SELECT COUNT(*) as cnt FROM traces WHERE workspace_id = ? AND created_at >= unixepoch() - 86400'
      ).get(workspaceId) as { cnt: number }).cnt
      return { conversations, memories, tasks }
    }
  }
}
