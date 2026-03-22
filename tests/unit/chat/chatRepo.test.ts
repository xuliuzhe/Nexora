import { describe, it, expect, beforeEach } from 'vitest'
import Database from 'better-sqlite3'
import { CREATE_TABLES } from '../../../src/main/database/schema'
import { createChatRepo } from '../../../src/main/database/repositories/chatRepo'

describe('ChatRepo', () => {
  let db: Database.Database
  let repo: ReturnType<typeof createChatRepo>

  beforeEach(() => {
    db = new Database(':memory:')
    db.exec(CREATE_TABLES)
    db.prepare('INSERT INTO schema_version (version) VALUES (3)').run()
    db.prepare("INSERT INTO users (id, name, token) VALUES ('u1', 'Test', 'tok1')").run()
    db.prepare("INSERT INTO workspaces (id, user_id, name, is_default) VALUES ('ws1', 'u1', 'Default', 1)").run()
    repo = createChatRepo(db)
  })

  describe('rooms', () => {
    it('should create a room', () => {
      const room = repo.createRoom('u1', 'ws1', 'Test Room')
      expect(room.userId).toBe('u1')
      expect(room.workspaceId).toBe('ws1')
      expect(room.title).toBe('Test Room')
      expect(room.createdAt).toBeGreaterThan(0)
    })

    it('should list rooms for user+workspace', () => {
      repo.createRoom('u1', 'ws1', 'Room 1')
      repo.createRoom('u1', 'ws1', 'Room 2')
      const rooms = repo.getRooms('u1', 'ws1')
      expect(rooms).toHaveLength(2)
    })

    it('should delete room and cascade messages', () => {
      const room = repo.createRoom('u1', 'ws1', 'To Delete')
      repo.addMessage({ roomId: room.id, role: 'user', contentType: 'text', content: { text: 'hello' } })
      repo.deleteRoom(room.id)
      expect(repo.getRoom(room.id)).toBeUndefined()
      expect(repo.getMessages(room.id)).toHaveLength(0)
    })

    it('should update room title', () => {
      const room = repo.createRoom('u1', 'ws1')
      repo.updateRoomTitle(room.id, 'New Title')
      expect(repo.getRoom(room.id)!.title).toBe('New Title')
    })
  })

  describe('messages', () => {
    it('should add and retrieve messages', () => {
      const room = repo.createRoom('u1', 'ws1')
      repo.addMessage({ roomId: room.id, role: 'user', contentType: 'text', content: { text: 'hello' } })
      repo.addMessage({ roomId: room.id, role: 'agent', agentName: 'coding', contentType: 'text', content: { text: 'hi' } })
      const msgs = repo.getMessages(room.id)
      expect(msgs).toHaveLength(2)
      expect(msgs[0].role).toBe('user')
      expect((msgs[0].content as any).text).toBe('hello')
      expect(msgs[1].agentName).toBe('coding')
    })

    it('should respect limit param', () => {
      const room = repo.createRoom('u1', 'ws1')
      for (let i = 0; i < 10; i++) {
        repo.addMessage({ roomId: room.id, role: 'user', contentType: 'text', content: { text: `msg-${i}` } })
      }
      const limited = repo.getMessages(room.id, 3)
      expect(limited).toHaveLength(3)
    })

    it('should store tool_call and tool_result types', () => {
      const room = repo.createRoom('u1', 'ws1')
      const toolCall = repo.addMessage({
        roomId: room.id, role: 'agent', agentName: 'coding',
        contentType: 'tool_call',
        content: { toolName: 'run_command', args: { command: 'ls' } }
      })
      repo.addMessage({
        roomId: room.id, role: 'system',
        contentType: 'tool_result',
        content: { toolName: 'run_command', result: 'file1.txt', success: true },
        parentId: toolCall.id
      })
      const msgs = repo.getMessages(room.id)
      expect(msgs).toHaveLength(2)
      expect(msgs[0].contentType).toBe('tool_call')
      expect(msgs[1].parentId).toBe(toolCall.id)
    })

    it('should get latest message', () => {
      const room = repo.createRoom('u1', 'ws1')
      repo.addMessage({ roomId: room.id, role: 'user', contentType: 'text', content: { text: 'first' } })
      repo.addMessage({ roomId: room.id, role: 'user', contentType: 'text', content: { text: 'second' } })
      const latest = repo.getLatestMessage(room.id)
      expect((latest!.content as any).text).toBe('second')
    })
  })
})
