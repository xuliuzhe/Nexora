import type Database from 'better-sqlite3'
import { randomUUID } from 'crypto'

export interface User {
  id: string
  name: string
  token: string
  avatar_url: string | null
  agent_config: string
  created_at: string
  updated_at: string
}

export function createUserRepo(db: Database.Database) {
  return {
    create(name: string, token: string): User {
      const id = randomUUID()
      db.prepare('INSERT INTO users (id, name, token) VALUES (?, ?, ?)').run(id, name, token)
      const row = this.getById(id)
      if (!row) throw new Error(`Insert succeeded but row ${id} not found`)
      return row
    },
    getById(id: string): User | undefined {
      return db.prepare('SELECT * FROM users WHERE id = ?').get(id) as User | undefined
    },
    getByToken(token: string): User | undefined {
      return db.prepare('SELECT * FROM users WHERE token = ?').get(token) as User | undefined
    },
    list(): User[] {
      return db.prepare('SELECT * FROM users ORDER BY created_at').all() as User[]
    },
    count(): number {
      return (db.prepare('SELECT COUNT(*) as cnt FROM users').get() as { cnt: number }).cnt
    },
    updateAgentConfig(id: string, config: Record<string, unknown>): void {
      db.prepare(`UPDATE users SET agent_config = ?, updated_at = datetime('now') WHERE id = ?`)
        .run(JSON.stringify(config), id)
    },
    delete(id: string): void {
      db.prepare('DELETE FROM users WHERE id = ?').run(id)
    }
  }
}
