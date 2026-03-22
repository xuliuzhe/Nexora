import type Database from 'better-sqlite3'
import { randomUUID } from 'crypto'

export interface UserChannel {
  id: string
  user_id: string
  channel_name: string
  channel_user_id: string
  default_workspace_id: string | null
  metadata: string
  created_at: string
}

export function createUserChannelRepo(db: Database.Database) {
  return {
    bind(userId: string, channelName: string, channelUserId: string, metadata = '{}'): UserChannel {
      const id = randomUUID()
      db.prepare('INSERT INTO user_channels (id, user_id, channel_name, channel_user_id, metadata) VALUES (?, ?, ?, ?, ?)')
        .run(id, userId, channelName, channelUserId, metadata)
      const row = this.getById(id)
      if (!row) throw new Error(`Insert succeeded but row ${id} not found`)
      return row
    },
    getById(id: string): UserChannel | undefined {
      return db.prepare('SELECT * FROM user_channels WHERE id = ?').get(id) as UserChannel | undefined
    },
    getByChannel(channelName: string, channelUserId: string): UserChannel | undefined {
      return db.prepare('SELECT * FROM user_channels WHERE channel_name = ? AND channel_user_id = ?')
        .get(channelName, channelUserId) as UserChannel | undefined
    },
    getByUserId(userId: string): UserChannel[] {
      return db.prepare('SELECT * FROM user_channels WHERE user_id = ?').all(userId) as UserChannel[]
    },
    unbind(id: string): void {
      db.prepare('DELETE FROM user_channels WHERE id = ?').run(id)
    },
    setDefaultWorkspace(id: string, workspaceId: string | null): void {
      db.prepare('UPDATE user_channels SET default_workspace_id = ? WHERE id = ?').run(workspaceId, id)
    }
  }
}
