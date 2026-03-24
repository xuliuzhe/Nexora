import type Database from 'better-sqlite3'
import { randomUUID } from 'crypto'
import type {
  ChatRoom, ChatMessage, ChatRoomRow, ChatMessageRow,
  ChatRole, ChatContentType
} from '../../chat/types'

function rowToRoom(row: ChatRoomRow): ChatRoom {
  return {
    id: row.id,
    userId: row.user_id,
    workspaceId: row.workspace_id,
    title: row.title,
    agentId: row.agent_id ?? undefined,
    agentName: row.agent_name ?? undefined,
    createdAt: row.created_at,
    updatedAt: row.updated_at
  }
}

function rowToMessage(row: ChatMessageRow): ChatMessage {
  return {
    id: row.id,
    roomId: row.room_id,
    role: row.role,
    agentName: row.agent_name ?? undefined,
    contentType: row.content_type,
    content: JSON.parse(row.content),
    parentId: row.parent_id ?? undefined,
    createdAt: row.created_at
  }
}

export interface AddMessageInput {
  roomId: string
  role: ChatRole
  agentName?: string
  contentType: ChatContentType
  content: unknown
  parentId?: string
}

export function createChatRepo(db: Database.Database) {
  // Monotonic counter for message ordering within same timestamp
  let seq = 0

  return {
    createRoom(userId: string, workspaceId: string, title = 'New Chat', agentName?: string): ChatRoom {
      const id = randomUUID()
      const now = Math.floor(Date.now() / 1000)
      db.prepare(
        'INSERT INTO chat_rooms (id, user_id, workspace_id, title, agent_name, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)'
      ).run(id, userId, workspaceId, title, agentName ?? null, now, now)
      return rowToRoom(db.prepare('SELECT * FROM chat_rooms WHERE id = ?').get(id) as ChatRoomRow)
    },

    getRoomByAgentName(userId: string, workspaceId: string, agentName: string): ChatRoom | undefined {
      const row = db.prepare(
        'SELECT * FROM chat_rooms WHERE user_id = ? AND workspace_id = ? AND agent_name = ? ORDER BY updated_at DESC LIMIT 1'
      ).get(userId, workspaceId, agentName) as ChatRoomRow | undefined
      return row ? rowToRoom(row) : undefined
    },

    getRooms(userId: string, workspaceId: string): ChatRoom[] {
      const rows = db.prepare(
        'SELECT * FROM chat_rooms WHERE user_id = ? AND workspace_id = ? ORDER BY updated_at DESC'
      ).all(userId, workspaceId) as ChatRoomRow[]
      return rows.map(rowToRoom)
    },

    getRoom(roomId: string): ChatRoom | undefined {
      const row = db.prepare('SELECT * FROM chat_rooms WHERE id = ?').get(roomId) as ChatRoomRow | undefined
      return row ? rowToRoom(row) : undefined
    },

    updateRoomTitle(roomId: string, title: string): void {
      const now = Math.floor(Date.now() / 1000)
      db.prepare('UPDATE chat_rooms SET title = ?, updated_at = ? WHERE id = ?').run(title, now, roomId)
    },

    deleteRoom(roomId: string): void {
      db.prepare('DELETE FROM chat_rooms WHERE id = ?').run(roomId)
    },

    addMessage(input: AddMessageInput): ChatMessage {
      const id = randomUUID()
      const now = Math.floor(Date.now() / 1000)
      seq++
      db.prepare(
        'INSERT INTO chat_messages (id, room_id, role, agent_name, content_type, content, parent_id, created_at, seq) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)'
      ).run(id, input.roomId, input.role, input.agentName ?? null, input.contentType, JSON.stringify(input.content), input.parentId ?? null, now, seq)
      // Update room's updated_at
      db.prepare('UPDATE chat_rooms SET updated_at = ? WHERE id = ?').run(now, input.roomId)
      return rowToMessage(db.prepare('SELECT * FROM chat_messages WHERE id = ?').get(id) as ChatMessageRow)
    },

    getMessages(roomId: string, limit = 50, before?: number): ChatMessage[] {
      let rows: ChatMessageRow[]
      if (before) {
        rows = db.prepare(
          'SELECT * FROM chat_messages WHERE room_id = ? AND created_at < ? ORDER BY seq ASC LIMIT ?'
        ).all(roomId, before, limit) as ChatMessageRow[]
      } else {
        // Get latest N messages in chronological order
        rows = db.prepare(
          'SELECT * FROM (SELECT * FROM chat_messages WHERE room_id = ? ORDER BY seq DESC LIMIT ?) ORDER BY seq ASC'
        ).all(roomId, limit) as ChatMessageRow[]
      }
      return rows.map(rowToMessage)
    },

    getLatestMessage(roomId: string): ChatMessage | undefined {
      const row = db.prepare(
        'SELECT * FROM chat_messages WHERE room_id = ? ORDER BY seq DESC LIMIT 1'
      ).get(roomId) as ChatMessageRow | undefined
      return row ? rowToMessage(row) : undefined
    }
  }
}
