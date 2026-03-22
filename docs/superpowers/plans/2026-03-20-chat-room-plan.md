# Chat Room Implementation Plan

> **For agentic workers:** REQUIRED: Use superpowers:subagent-driven-development (if subagents available) or superpowers:executing-plans to implement this plan. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace DebugPage with a full-featured chat room with persistent conversations, real-time Agent observation, and tool call visibility.

**Architecture:** New chat engine with dedicated tables (chat_rooms, chat_messages), ChatService orchestration layer, ChatEventEmitter for real-time push, and React components using Arco Design.

**Tech Stack:** Electron + better-sqlite3, React 19, Arco Design, SWR, IPC event system

---

## Chunk 1: Data Layer

### Task 1: Chat Types

**Files:**
- Create: `src/main/chat/types.ts`

- [ ] **Step 1: Create the chat types file**

```typescript
// src/main/chat/types.ts

export type ChatRole = 'user' | 'agent' | 'system'
export type ChatContentType = 'text' | 'tool_call' | 'tool_result' | 'status'

export interface ChatRoom {
  id: string
  userId: string
  workspaceId: string
  title: string
  createdAt: number
  updatedAt: number
}

export interface ChatMessage {
  id: string
  roomId: string
  role: ChatRole
  agentName?: string
  contentType: ChatContentType
  content: TextContent | ToolCallContent | ToolResultContent | StatusContent
  parentId?: string
  createdAt: number
}

export interface TextContent { text: string }
export interface ToolCallContent { toolName: string; args: Record<string, unknown> }
export interface ToolResultContent { toolName: string; result: string; success: boolean; durationMs?: number }
export interface StatusContent { status: 'thinking' | 'executing' | 'completed' | 'failed'; detail?: string }

// DB row types (snake_case, content is JSON string)
export interface ChatRoomRow {
  id: string
  user_id: string
  workspace_id: string
  title: string
  created_at: number
  updated_at: number
}

export interface ChatMessageRow {
  id: string
  room_id: string
  role: ChatRole
  agent_name: string | null
  content_type: ChatContentType
  content: string // JSON
  parent_id: string | null
  created_at: number
}

export interface ChatEvent {
  type: 'message' | 'status'
  roomId: string
  data: ChatMessage | StatusContent
}
```

- [ ] **Step 2: Commit**

```bash
git add src/main/chat/types.ts
git commit -m "feat(chat): add chat room type definitions"
```

### Task 2: Database Schema & Migration

**Files:**
- Modify: `src/main/database/schema.ts` — bump SCHEMA_VERSION to 3, add chat tables to CREATE_TABLES
- Modify: `src/main/database/migrations.ts` — add migrateV2ToV3

- [ ] **Step 1: Update schema.ts**

Change `SCHEMA_VERSION = 2` → `SCHEMA_VERSION = 3`

Add to `CREATE_TABLES` string (after task_logs indexes, before schema_version table):

```sql
-- 聊天室表
CREATE TABLE IF NOT EXISTS chat_rooms (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  workspace_id TEXT NOT NULL,
  title TEXT DEFAULT 'New Chat',
  created_at INTEGER NOT NULL DEFAULT (unixepoch()),
  updated_at INTEGER NOT NULL DEFAULT (unixepoch()),
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  FOREIGN KEY (workspace_id) REFERENCES workspaces(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_chat_rooms_user ON chat_rooms(user_id, workspace_id);

-- 聊天消息表
CREATE TABLE IF NOT EXISTS chat_messages (
  id TEXT PRIMARY KEY,
  room_id TEXT NOT NULL,
  role TEXT NOT NULL CHECK(role IN ('user', 'agent', 'system')),
  agent_name TEXT,
  content_type TEXT NOT NULL CHECK(content_type IN ('text', 'tool_call', 'tool_result', 'status')),
  content TEXT NOT NULL,
  parent_id TEXT,
  created_at INTEGER NOT NULL DEFAULT (unixepoch()),
  FOREIGN KEY (room_id) REFERENCES chat_rooms(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_chat_messages_room ON chat_messages(room_id, created_at);
```

- [ ] **Step 2: Add migration function to migrations.ts**

Add `if (currentVersion < 3) { migrateV2ToV3(db) }` in the migration chain.

```typescript
function migrateV2ToV3(db: Database.Database): void {
  log.info('Running migration v2 → v3: Adding chat rooms')

  const migrate = db.transaction(() => {
    db.exec(`
      CREATE TABLE IF NOT EXISTS chat_rooms (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        workspace_id TEXT NOT NULL,
        title TEXT DEFAULT 'New Chat',
        created_at INTEGER NOT NULL DEFAULT (unixepoch()),
        updated_at INTEGER NOT NULL DEFAULT (unixepoch()),
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
        FOREIGN KEY (workspace_id) REFERENCES workspaces(id) ON DELETE CASCADE
      );
      CREATE INDEX IF NOT EXISTS idx_chat_rooms_user ON chat_rooms(user_id, workspace_id);

      CREATE TABLE IF NOT EXISTS chat_messages (
        id TEXT PRIMARY KEY,
        room_id TEXT NOT NULL,
        role TEXT NOT NULL CHECK(role IN ('user', 'agent', 'system')),
        agent_name TEXT,
        content_type TEXT NOT NULL CHECK(content_type IN ('text', 'tool_call', 'tool_result', 'status')),
        content TEXT NOT NULL,
        parent_id TEXT,
        created_at INTEGER NOT NULL DEFAULT (unixepoch()),
        FOREIGN KEY (room_id) REFERENCES chat_rooms(id) ON DELETE CASCADE
      );
      CREATE INDEX IF NOT EXISTS idx_chat_messages_room ON chat_messages(room_id, created_at);
    `)

    db.prepare('UPDATE schema_version SET version = 3').run()
  })

  migrate()
  log.info('Migration v2 → v3 completed')
}
```

- [ ] **Step 3: Run typecheck**

```bash
npm run typecheck
```

- [ ] **Step 4: Commit**

```bash
git add src/main/database/schema.ts src/main/database/migrations.ts
git commit -m "feat(chat): add chat_rooms and chat_messages tables (schema v3)"
```

### Task 3: Chat Repository

**Files:**
- Create: `src/main/database/repositories/chatRepo.ts`
- Create: `tests/unit/chat/chatRepo.test.ts`

- [ ] **Step 1: Write the test**

```typescript
// tests/unit/chat/chatRepo.test.ts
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
    // Create test user and workspace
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

    it('should respect limit and before params', () => {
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
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

```bash
npx vitest run tests/unit/chat/chatRepo.test.ts
```

Expected: FAIL — `createChatRepo` does not exist

- [ ] **Step 3: Implement chatRepo.ts**

```typescript
// src/main/database/repositories/chatRepo.ts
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
  return {
    createRoom(userId: string, workspaceId: string, title = 'New Chat'): ChatRoom {
      const id = randomUUID()
      const now = Math.floor(Date.now() / 1000)
      db.prepare(
        'INSERT INTO chat_rooms (id, user_id, workspace_id, title, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)'
      ).run(id, userId, workspaceId, title, now, now)
      return rowToRoom(db.prepare('SELECT * FROM chat_rooms WHERE id = ?').get(id) as ChatRoomRow)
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
      db.prepare(
        'INSERT INTO chat_messages (id, room_id, role, agent_name, content_type, content, parent_id, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
      ).run(id, input.roomId, input.role, input.agentName ?? null, input.contentType, JSON.stringify(input.content), input.parentId ?? null, now)
      // Update room's updated_at
      db.prepare('UPDATE chat_rooms SET updated_at = ? WHERE id = ?').run(now, input.roomId)
      return rowToMessage(db.prepare('SELECT * FROM chat_messages WHERE id = ?').get(id) as ChatMessageRow)
    },

    getMessages(roomId: string, limit = 50, before?: number): ChatMessage[] {
      let rows: ChatMessageRow[]
      if (before) {
        rows = db.prepare(
          'SELECT * FROM chat_messages WHERE room_id = ? AND created_at < ? ORDER BY created_at ASC LIMIT ?'
        ).all(roomId, before, limit) as ChatMessageRow[]
      } else {
        // Get latest N messages in chronological order
        rows = db.prepare(
          'SELECT * FROM (SELECT * FROM chat_messages WHERE room_id = ? ORDER BY created_at DESC LIMIT ?) sub ORDER BY created_at ASC'
        ).all(roomId, limit) as ChatMessageRow[]
      }
      return rows.map(rowToMessage)
    },

    getLatestMessage(roomId: string): ChatMessage | undefined {
      const row = db.prepare(
        'SELECT * FROM chat_messages WHERE room_id = ? ORDER BY created_at DESC LIMIT 1'
      ).get(roomId) as ChatMessageRow | undefined
      return row ? rowToMessage(row) : undefined
    }
  }
}
```

- [ ] **Step 4: Run tests**

```bash
npx vitest run tests/unit/chat/chatRepo.test.ts
```

Expected: ALL PASS

- [ ] **Step 5: Commit**

```bash
git add src/main/database/repositories/chatRepo.ts tests/unit/chat/chatRepo.test.ts
git commit -m "feat(chat): add ChatRepo with room and message CRUD"
```

---

## Chunk 2: Service Layer

### Task 4: IPC Channels

**Files:**
- Modify: `src/shared/ipcChannels.ts`

- [ ] **Step 1: Add chat IPC channels**

Add after the Debug section:

```typescript
  // Chat
  CHAT_ROOM_LIST: 'chat:room:list',
  CHAT_ROOM_CREATE: 'chat:room:create',
  CHAT_ROOM_DELETE: 'chat:room:delete',
  CHAT_HISTORY: 'chat:history',
  CHAT_SEND: 'chat:send',
  CHAT_CANCEL: 'chat:cancel',

  // Chat events (main → renderer)
  CHAT_EVENT: 'event:chat',
```

- [ ] **Step 2: Commit**

```bash
git add src/shared/ipcChannels.ts
git commit -m "feat(chat): add CHAT_* IPC channels"
```

### Task 5: ChatEventEmitter

**Files:**
- Create: `src/main/chat/ChatEventEmitter.ts`

- [ ] **Step 1: Create ChatEventEmitter**

```typescript
// src/main/chat/ChatEventEmitter.ts
import { emitToRenderer } from '../bridge/eventEmitter'
import { IPC } from '../../shared/ipcChannels'
import type { ChatMessage, ChatEvent, StatusContent } from './types'

export class ChatEventEmitter {
  emitMessage(msg: ChatMessage): void {
    const event: ChatEvent = { type: 'message', roomId: msg.roomId, data: msg }
    emitToRenderer(IPC.CHAT_EVENT, event)
  }

  emitStatus(roomId: string, status: StatusContent): void {
    const event: ChatEvent = { type: 'status', roomId, data: status }
    emitToRenderer(IPC.CHAT_EVENT, event)
  }
}
```

- [ ] **Step 2: Commit**

```bash
git add src/main/chat/ChatEventEmitter.ts
git commit -m "feat(chat): add ChatEventEmitter for real-time push"
```

### Task 6: ChatService

**Files:**
- Create: `src/main/chat/ChatService.ts`
- Create: `tests/unit/chat/chatService.test.ts`

- [ ] **Step 1: Write the test**

```typescript
// tests/unit/chat/chatService.test.ts
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { ChatService } from '../../../src/main/chat/ChatService'

describe('ChatService', () => {
  const mockRepo = {
    createRoom: vi.fn().mockReturnValue({ id: 'room1', userId: 'u1', workspaceId: 'ws1', title: 'New Chat', createdAt: 1000, updatedAt: 1000 }),
    getRooms: vi.fn().mockReturnValue([]),
    getRoom: vi.fn(),
    updateRoomTitle: vi.fn(),
    deleteRoom: vi.fn(),
    addMessage: vi.fn().mockImplementation((input) => ({
      id: 'msg-' + Date.now(),
      roomId: input.roomId,
      role: input.role,
      agentName: input.agentName,
      contentType: input.contentType,
      content: input.content,
      parentId: input.parentId,
      createdAt: Math.floor(Date.now() / 1000)
    })),
    getMessages: vi.fn().mockReturnValue([]),
    getLatestMessage: vi.fn()
  }

  const mockCoordinator = {
    handleMessage: vi.fn().mockResolvedValue('Agent response'),
    cancelAll: vi.fn(),
    dispose: vi.fn(),
    bus: { dispose: vi.fn() }
  }
  const mockCoordinatorFactory = vi.fn().mockReturnValue(mockCoordinator)

  const mockEmitter = {
    emitMessage: vi.fn(),
    emitStatus: vi.fn()
  }

  let service: ChatService

  beforeEach(() => {
    vi.clearAllMocks()
    service = new ChatService(mockRepo as any, mockCoordinatorFactory, mockEmitter as any)
  })

  it('should create a room', () => {
    const room = service.createRoom('u1', 'ws1', 'Test')
    expect(mockRepo.createRoom).toHaveBeenCalledWith('u1', 'ws1', 'Test')
    expect(room.id).toBe('room1')
  })

  it('should list rooms', () => {
    service.getRooms('u1', 'ws1')
    expect(mockRepo.getRooms).toHaveBeenCalledWith('u1', 'ws1')
  })

  it('should get history', () => {
    service.getHistory('room1', 50)
    expect(mockRepo.getMessages).toHaveBeenCalledWith('room1', 50, undefined)
  })

  it('should send message and get agent response', async () => {
    mockRepo.getRoom.mockReturnValue({ id: 'room1', userId: 'u1', workspaceId: 'ws1' })
    await service.sendMessage('room1', 'hello', 'u1', 'ws1')

    // Should save user message
    expect(mockRepo.addMessage).toHaveBeenCalledWith(
      expect.objectContaining({ roomId: 'room1', role: 'user', contentType: 'text' })
    )
    // Should emit user message
    expect(mockEmitter.emitMessage).toHaveBeenCalled()
    // Should emit thinking status
    expect(mockEmitter.emitStatus).toHaveBeenCalledWith('room1', expect.objectContaining({ status: 'thinking' }))
    // Should call coordinator
    expect(mockCoordinatorFactory).toHaveBeenCalledWith('u1')
    // Should save agent response
    expect(mockRepo.addMessage).toHaveBeenCalledWith(
      expect.objectContaining({ roomId: 'room1', role: 'agent', contentType: 'text' })
    )
  })

  it('should cancel active execution', async () => {
    mockRepo.getRoom.mockReturnValue({ id: 'room1', userId: 'u1', workspaceId: 'ws1' })
    // Start a message (don't await)
    const p = service.sendMessage('room1', 'hello', 'u1', 'ws1')
    service.cancelExecution('room1')
    await p
    // Should emit failed status
    expect(mockEmitter.emitStatus).toHaveBeenCalledWith('room1', expect.objectContaining({ status: 'completed' }))
  })
})
```

- [ ] **Step 2: Run test to verify failure**

```bash
npx vitest run tests/unit/chat/chatService.test.ts
```

- [ ] **Step 3: Implement ChatService**

```typescript
// src/main/chat/ChatService.ts
import type { createChatRepo } from '../database/repositories/chatRepo'
import type { ChatEventEmitter } from './ChatEventEmitter'
import type { ChatRoom, ChatMessage } from './types'
import type { CoordinatorAgent } from '../agent/CoordinatorAgent'
import type { AgentContext, ToolProgressEvent } from '../agent/types'
import { createChildLogger } from '../logger'

const log = createChildLogger('chat-service')

type CoordinatorFactory = (userId: string) => CoordinatorAgent
type ChatRepo = ReturnType<typeof createChatRepo>

export class ChatService {
  private coordinators = new Map<string, CoordinatorAgent>()
  private activeAborts = new Map<string, AbortController>()

  constructor(
    private repo: ChatRepo,
    private coordinatorFactory: CoordinatorFactory,
    private emitter: ChatEventEmitter
  ) {}

  createRoom(userId: string, workspaceId: string, title?: string): ChatRoom {
    return this.repo.createRoom(userId, workspaceId, title)
  }

  getRooms(userId: string, workspaceId: string): ChatRoom[] {
    return this.repo.getRooms(userId, workspaceId)
  }

  getHistory(roomId: string, limit = 50, before?: number): ChatMessage[] {
    return this.repo.getMessages(roomId, limit, before)
  }

  deleteRoom(roomId: string): void {
    this.repo.deleteRoom(roomId)
  }

  async sendMessage(roomId: string, text: string, userId: string, workspaceId: string): Promise<void> {
    // 1. Save and emit user message
    const userMsg = this.repo.addMessage({
      roomId, role: 'user', contentType: 'text', content: { text }
    })
    this.emitter.emitMessage(userMsg)

    // 2. Emit thinking status
    this.emitter.emitStatus(roomId, { status: 'thinking' })

    // 3. Get or create coordinator
    const coordinator = this.getCoordinator(userId)

    // 4. Set up abort controller
    const abortController = new AbortController()
    this.activeAborts.set(roomId, abortController)

    try {
      // 5. Build context with tool progress callback
      const context: AgentContext = {
        userId,
        workspaceId,
        conversationId: roomId,
        llmClient: undefined as any, // Coordinator uses its own clients
        memories: [],
        abortSignal: abortController.signal,
        onProgress: (event: ToolProgressEvent) => {
          this.handleToolProgress(roomId, event)
        }
      }

      // 6. Execute
      this.emitter.emitStatus(roomId, { status: 'executing' })
      const response = await coordinator.handleMessage(text, context)

      // 7. Save and emit agent response
      const agentMsg = this.repo.addMessage({
        roomId, role: 'agent', contentType: 'text',
        agentName: 'coordinator',
        content: { text: response }
      })
      this.emitter.emitMessage(agentMsg)
      this.emitter.emitStatus(roomId, { status: 'completed' })
    } catch (err: any) {
      if (err.name === 'AbortError') {
        this.emitter.emitStatus(roomId, { status: 'completed', detail: 'Cancelled' })
      } else {
        log.error({ err, roomId }, 'Chat message failed')
        const errorMsg = this.repo.addMessage({
          roomId, role: 'system', contentType: 'text',
          content: { text: `错误: ${err.message}` }
        })
        this.emitter.emitMessage(errorMsg)
        this.emitter.emitStatus(roomId, { status: 'failed', detail: err.message })
      }
    } finally {
      this.activeAborts.delete(roomId)
    }
  }

  cancelExecution(roomId: string): void {
    const controller = this.activeAborts.get(roomId)
    if (controller) {
      controller.abort()
    }
  }

  private getCoordinator(userId: string): CoordinatorAgent {
    let coordinator = this.coordinators.get(userId)
    if (!coordinator) {
      coordinator = this.coordinatorFactory(userId)
      this.coordinators.set(userId, coordinator)
    }
    return coordinator
  }

  private handleToolProgress(roomId: string, event: ToolProgressEvent): void {
    if (event.status === 'calling') {
      const msg = this.repo.addMessage({
        roomId, role: 'agent', agentName: event.agentName,
        contentType: 'tool_call',
        content: { toolName: event.toolName, args: event.toolArgs }
      })
      this.emitter.emitMessage(msg)
    } else if (event.status === 'executed' || event.status === 'error') {
      const msg = this.repo.addMessage({
        roomId, role: 'system',
        contentType: 'tool_result',
        content: {
          toolName: event.toolName,
          result: event.result ?? event.error ?? '',
          success: event.status === 'executed'
        }
      })
      this.emitter.emitMessage(msg)
    }
  }

  dispose(): void {
    for (const controller of this.activeAborts.values()) {
      controller.abort()
    }
    this.activeAborts.clear()
    for (const coordinator of this.coordinators.values()) {
      coordinator.dispose()
    }
    this.coordinators.clear()
  }
}
```

- [ ] **Step 4: Run tests**

```bash
npx vitest run tests/unit/chat/chatService.test.ts
```

- [ ] **Step 5: Commit**

```bash
git add src/main/chat/ChatService.ts tests/unit/chat/chatService.test.ts
git commit -m "feat(chat): add ChatService with message orchestration"
```

### Task 7: Chat Bridge & Bootstrap Wiring

**Files:**
- Create: `src/main/bridge/chatBridge.ts`
- Modify: `src/main/bridge/types.ts` — add ChatService to BridgeDeps
- Modify: `src/main/bridge/index.ts` — register chatBridge
- Modify: `src/main/bootstrap.ts` — create and wire ChatService

- [ ] **Step 1: Create chatBridge.ts**

```typescript
// src/main/bridge/chatBridge.ts
import { ipcMain } from 'electron'
import { IPC } from '../../shared/ipcChannels'
import type { BridgeDeps } from './types'

export function registerChatBridge(deps: BridgeDeps): void {
  const { chatService } = deps

  ipcMain.handle(IPC.CHAT_ROOM_LIST, (_e, args: [string, string]) => {
    const [userId, workspaceId] = args
    return chatService.getRooms(userId, workspaceId)
  })

  ipcMain.handle(IPC.CHAT_ROOM_CREATE, (_e, args: [string, string, string?]) => {
    const [userId, workspaceId, title] = args
    return chatService.createRoom(userId, workspaceId, title)
  })

  ipcMain.handle(IPC.CHAT_ROOM_DELETE, (_e, roomId: string) => {
    chatService.deleteRoom(roomId)
  })

  ipcMain.handle(IPC.CHAT_HISTORY, (_e, args: [string, number?, number?]) => {
    const [roomId, limit, before] = args
    return chatService.getHistory(roomId, limit, before)
  })

  ipcMain.handle(IPC.CHAT_SEND, (_e, args: [string, string, string, string]) => {
    const [roomId, text, userId, workspaceId] = args
    // Fire and forget — response comes via events
    chatService.sendMessage(roomId, text, userId, workspaceId)
  })

  ipcMain.handle(IPC.CHAT_CANCEL, (_e, roomId: string) => {
    chatService.cancelExecution(roomId)
  })
}
```

- [ ] **Step 2: Add ChatService to BridgeDeps**

In `src/main/bridge/types.ts`, add import and field:

```typescript
import type { ChatService } from '../chat/ChatService'
// ... in BridgeDeps interface:
  chatService: ChatService
```

- [ ] **Step 3: Register chatBridge in index.ts**

```typescript
import { registerChatBridge } from './chatBridge'
// ... in registerAllBridges():
  registerChatBridge(deps)
```

- [ ] **Step 4: Wire ChatService in bootstrap.ts**

Add after coordinator factory section (step 5) and before channel system (step 6):

```typescript
import { createChatRepo } from './database/repositories/chatRepo'
import { ChatService } from './chat/ChatService'
import { ChatEventEmitter } from './chat/ChatEventEmitter'

// ... inside bootstrap(), after repos creation:
// In repos object, add:
//   chat: createChatRepo(db),

// After coordinator factory:
// 5.5 Chat service
const chatEmitter = new ChatEventEmitter()
const chatService = new ChatService(repos.chat, coordinatorFactory, chatEmitter)
log.info('Chat service initialized')

// Update registerAllBridges call:
registerAllBridges({
  ...repos, sessionManager, channelManager, costTracker, chatService
})

// Update return to include chatService:
return { db, channelManager, sessionManager, workerPool, repos, costTracker, chatService }
```

- [ ] **Step 5: Run typecheck**

```bash
npm run typecheck
```

- [ ] **Step 6: Run all tests**

```bash
npm test
```

- [ ] **Step 7: Commit**

```bash
git add src/main/bridge/chatBridge.ts src/main/bridge/types.ts src/main/bridge/index.ts src/main/bootstrap.ts src/main/database/repositories/chatRepo.ts
git commit -m "feat(chat): wire ChatService into bridges and bootstrap"
```

---

## Chunk 3: Renderer — Hooks & Components

### Task 8: Chat Hooks

**Files:**
- Create: `src/renderer/hooks/useChat.ts`
- Create: `src/renderer/hooks/useChatRooms.ts`

- [ ] **Step 1: Create useChatRooms.ts**

```typescript
// src/renderer/hooks/useChatRooms.ts
import { useIpc } from './useIpc'
import { IPC } from '../../shared/ipcChannels'
import type { ChatRoom } from '../../main/chat/types'

export function useChatRooms(userId: string | undefined, workspaceId: string | undefined) {
  const { data, error, loading, refresh } = useIpc<ChatRoom[]>(
    IPC.CHAT_ROOM_LIST,
    userId && workspaceId ? [userId, workspaceId] : undefined
  )

  const createRoom = async (title?: string) => {
    if (!userId || !workspaceId) return null
    const room = await window.electronAPI.invoke(IPC.CHAT_ROOM_CREATE, [userId, workspaceId, title])
    refresh()
    return room as ChatRoom
  }

  const deleteRoom = async (roomId: string) => {
    await window.electronAPI.invoke(IPC.CHAT_ROOM_DELETE, roomId)
    refresh()
  }

  return { rooms: data ?? [], error, loading, refresh, createRoom, deleteRoom }
}
```

- [ ] **Step 2: Create useChat.ts**

```typescript
// src/renderer/hooks/useChat.ts
import { useState, useCallback, useRef, useEffect } from 'react'
import { useIpc } from './useIpc'
import { useIpcEvent } from './useIpcEvent'
import { IPC } from '../../shared/ipcChannels'
import type { ChatMessage, ChatEvent, StatusContent } from '../../main/chat/types'

export function useChat(roomId: string | undefined) {
  const { data: history, loading } = useIpc<ChatMessage[]>(
    IPC.CHAT_HISTORY,
    roomId ? [roomId, 100] : undefined
  )
  const [liveMessages, setLiveMessages] = useState<ChatMessage[]>([])
  const [status, setStatus] = useState<StatusContent | null>(null)
  const prevRoomId = useRef(roomId)

  // Reset live messages when room changes
  useEffect(() => {
    if (prevRoomId.current !== roomId) {
      setLiveMessages([])
      setStatus(null)
      prevRoomId.current = roomId
    }
  }, [roomId])

  // Listen for chat events
  useIpcEvent<ChatEvent>(IPC.CHAT_EVENT, useCallback((event) => {
    if (event.roomId !== roomId) return
    if (event.type === 'message') {
      setLiveMessages(prev => [...prev, event.data as ChatMessage])
    } else if (event.type === 'status') {
      const s = event.data as StatusContent
      setStatus(s)
      if (s.status === 'completed' || s.status === 'failed') {
        setTimeout(() => setStatus(null), 2000)
      }
    }
  }, [roomId]))

  // Merge history + live, deduplicate by id
  const messages = (() => {
    const all = [...(history ?? []), ...liveMessages]
    const seen = new Set<string>()
    return all.filter(m => {
      if (seen.has(m.id)) return false
      seen.add(m.id)
      return true
    })
  })()

  const isProcessing = status?.status === 'thinking' || status?.status === 'executing'

  const sendMessage = useCallback(async (text: string, userId: string, workspaceId: string) => {
    if (!roomId) return
    await window.electronAPI.invoke(IPC.CHAT_SEND, [roomId, text, userId, workspaceId])
  }, [roomId])

  const cancelExecution = useCallback(async () => {
    if (!roomId) return
    await window.electronAPI.invoke(IPC.CHAT_CANCEL, roomId)
  }, [roomId])

  return { messages, loading, isProcessing, status, sendMessage, cancelExecution }
}
```

- [ ] **Step 3: Commit**

```bash
git add src/renderer/hooks/useChat.ts src/renderer/hooks/useChatRooms.ts
git commit -m "feat(chat): add useChat and useChatRooms renderer hooks"
```

### Task 9: Chat UI Components

**Files:**
- Create: `src/renderer/pages/chat/ChatRoomPage.tsx`
- Create: `src/renderer/pages/chat/RoomList.tsx`
- Create: `src/renderer/pages/chat/MessageList.tsx`
- Create: `src/renderer/pages/chat/MessageBubble.tsx`
- Create: `src/renderer/pages/chat/ChatInput.tsx`

- [ ] **Step 1: Create MessageBubble.tsx**

```tsx
// src/renderer/pages/chat/MessageBubble.tsx
import { Tag, Typography, Collapse } from '@arco-design/web-react'
import { IconCheck, IconClose, IconTool, IconLoading } from '@arco-design/web-react/icon'
import type { ChatMessage, TextContent, ToolCallContent, ToolResultContent, StatusContent } from '../../../main/chat/types'

export function MessageBubble({ message }: { message: ChatMessage }) {
  const { role, contentType, agentName } = message

  if (contentType === 'status') {
    const c = message.content as StatusContent
    return (
      <div style={{ textAlign: 'center', padding: '4px 0', fontSize: 12, color: 'var(--color-text-3)' }}>
        {c.status === 'thinking' && <><IconLoading spin style={{ marginRight: 4 }} />思考中...</>}
        {c.status === 'executing' && <><IconLoading spin style={{ marginRight: 4 }} />执行中...</>}
        {c.status === 'completed' && <><IconCheck style={{ marginRight: 4, color: 'var(--color-success)' }} />完成</>}
        {c.status === 'failed' && <><IconClose style={{ marginRight: 4, color: 'var(--color-danger)' }} />失败: {c.detail}</>}
      </div>
    )
  }

  if (contentType === 'tool_call') {
    const c = message.content as ToolCallContent
    return (
      <div style={{ margin: '4px 0', padding: '0 48px' }}>
        <Collapse bordered={false} style={{ background: 'var(--color-fill-1)', borderRadius: 8 }}>
          <Collapse.Item
            name="tool"
            header={
              <span style={{ fontSize: 13 }}>
                <IconTool style={{ marginRight: 4 }} />
                <Tag size="small" color="arcoblue">{agentName}</Tag>
                {' 调用 '}
                <code style={{ fontFamily: 'monospace', fontSize: 12 }}>{c.toolName}</code>
              </span>
            }
          >
            <pre style={{ fontSize: 12, margin: 0, whiteSpace: 'pre-wrap', wordBreak: 'break-all' }}>
              {JSON.stringify(c.args, null, 2)}
            </pre>
          </Collapse.Item>
        </Collapse>
      </div>
    )
  }

  if (contentType === 'tool_result') {
    const c = message.content as ToolResultContent
    return (
      <div style={{ margin: '4px 0', padding: '0 48px' }}>
        <Collapse bordered={false} style={{
          background: c.success ? 'var(--color-success-light-1)' : 'var(--color-danger-light-1)',
          borderRadius: 8
        }}>
          <Collapse.Item
            name="result"
            header={
              <span style={{ fontSize: 13 }}>
                {c.success
                  ? <IconCheck style={{ marginRight: 4, color: 'var(--color-success)' }} />
                  : <IconClose style={{ marginRight: 4, color: 'var(--color-danger)' }} />
                }
                <code style={{ fontFamily: 'monospace', fontSize: 12 }}>{c.toolName}</code>
                {c.success ? ' 成功' : ' 失败'}
              </span>
            }
          >
            <pre style={{ fontSize: 12, margin: 0, whiteSpace: 'pre-wrap', wordBreak: 'break-all', maxHeight: 200, overflow: 'auto' }}>
              {c.result}
            </pre>
          </Collapse.Item>
        </Collapse>
      </div>
    )
  }

  // Text message
  const c = message.content as TextContent
  const isUser = role === 'user'

  return (
    <div style={{
      display: 'flex',
      justifyContent: isUser ? 'flex-end' : 'flex-start',
      padding: '6px 16px',
    }}>
      <div style={{
        maxWidth: '70%',
        padding: '10px 14px',
        borderRadius: isUser ? '16px 16px 4px 16px' : '16px 16px 16px 4px',
        background: isUser ? 'var(--color-primary-light-1)' : 'var(--color-fill-2)',
        color: isUser ? 'var(--color-primary-6)' : 'var(--color-text-1)',
      }}>
        {!isUser && agentName && (
          <div style={{ marginBottom: 4 }}>
            <Tag size="small" color="green">{agentName}</Tag>
          </div>
        )}
        <Typography.Text style={{ whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}>
          {c.text}
        </Typography.Text>
      </div>
    </div>
  )
}
```

- [ ] **Step 2: Create MessageList.tsx**

```tsx
// src/renderer/pages/chat/MessageList.tsx
import { useRef, useEffect } from 'react'
import { Spin } from '@arco-design/web-react'
import type { ChatMessage, StatusContent } from '../../../main/chat/types'
import { MessageBubble } from './MessageBubble'

interface Props {
  messages: ChatMessage[]
  loading: boolean
  status: StatusContent | null
}

export function MessageList({ messages, loading, status }: Props) {
  const endRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages.length, status])

  if (loading) {
    return <div style={{ display: 'flex', justifyContent: 'center', padding: 32 }}><Spin /></div>
  }

  return (
    <div style={{ flex: 1, overflow: 'auto', padding: '16px 0' }}>
      {messages.length === 0 ? (
        <div style={{ textAlign: 'center', padding: 64, color: 'var(--color-text-3)' }}>
          发送消息开始对话
        </div>
      ) : (
        messages.map(msg => <MessageBubble key={msg.id} message={msg} />)
      )}
      {status && (status.status === 'thinking' || status.status === 'executing') && (
        <MessageBubble message={{
          id: '__status__',
          roomId: '',
          role: 'system',
          contentType: 'status',
          content: status,
          createdAt: Date.now()
        }} />
      )}
      <div ref={endRef} />
    </div>
  )
}
```

- [ ] **Step 3: Create ChatInput.tsx**

```tsx
// src/renderer/pages/chat/ChatInput.tsx
import { useState } from 'react'
import { Input, Button, Space } from '@arco-design/web-react'
import { IconSend, IconStop } from '@arco-design/web-react/icon'

interface Props {
  onSend: (text: string) => void
  onCancel: () => void
  isProcessing: boolean
  disabled?: boolean
}

export function ChatInput({ onSend, onCancel, isProcessing, disabled }: Props) {
  const [input, setInput] = useState('')

  const handleSend = () => {
    const text = input.trim()
    if (!text || isProcessing) return
    onSend(text)
    setInput('')
  }

  return (
    <div style={{ padding: '12px 16px', borderTop: '1px solid var(--color-border)' }}>
      <Space style={{ width: '100%' }}>
        <Input.TextArea
          value={input}
          onChange={setInput}
          onPressEnter={(e) => {
            if (!e.shiftKey) {
              e.preventDefault()
              handleSend()
            }
          }}
          placeholder="输入消息... (Shift+Enter 换行)"
          autoSize={{ minRows: 1, maxRows: 4 }}
          disabled={disabled || isProcessing}
          style={{ flex: 1 }}
        />
        {isProcessing ? (
          <Button type="primary" status="danger" icon={<IconStop />} onClick={onCancel}>取消</Button>
        ) : (
          <Button type="primary" icon={<IconSend />} onClick={handleSend} disabled={disabled || !input.trim()}>发送</Button>
        )}
      </Space>
    </div>
  )
}
```

- [ ] **Step 4: Create RoomList.tsx**

```tsx
// src/renderer/pages/chat/RoomList.tsx
import { Button, Typography, Empty } from '@arco-design/web-react'
import { IconPlus, IconDelete } from '@arco-design/web-react/icon'
import type { ChatRoom } from '../../../main/chat/types'

interface Props {
  rooms: ChatRoom[]
  selectedRoomId: string | undefined
  onSelect: (roomId: string) => void
  onCreate: () => void
  onDelete: (roomId: string) => void
}

export function RoomList({ rooms, selectedRoomId, onSelect, onCreate, onDelete }: Props) {
  return (
    <div style={{
      width: 240, borderRight: '1px solid var(--color-border)',
      display: 'flex', flexDirection: 'column', height: '100%'
    }}>
      <div style={{ padding: '12px 16px', borderBottom: '1px solid var(--color-border)' }}>
        <Button type="primary" long icon={<IconPlus />} onClick={onCreate}>
          新对话
        </Button>
      </div>

      <div style={{ flex: 1, overflow: 'auto' }}>
        {rooms.length === 0 ? (
          <Empty description="暂无对话" style={{ marginTop: 32 }} />
        ) : (
          rooms.map(room => (
            <div
              key={room.id}
              onClick={() => onSelect(room.id)}
              style={{
                padding: '10px 16px',
                cursor: 'pointer',
                background: room.id === selectedRoomId ? 'var(--color-primary-light-1)' : 'transparent',
                borderBottom: '1px solid var(--color-border-1)',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
              }}
            >
              <div style={{ flex: 1, overflow: 'hidden' }}>
                <Typography.Text ellipsis style={{ fontSize: 14, fontWeight: 500 }}>
                  {room.title}
                </Typography.Text>
                <div style={{ fontSize: 12, color: 'var(--color-text-3)', marginTop: 2 }}>
                  {new Date(room.updatedAt * 1000).toLocaleString()}
                </div>
              </div>
              <IconDelete
                style={{ fontSize: 14, color: 'var(--color-text-3)', cursor: 'pointer', flexShrink: 0 }}
                onClick={(e) => { e.stopPropagation(); onDelete(room.id) }}
              />
            </div>
          ))
        )}
      </div>
    </div>
  )
}
```

- [ ] **Step 5: Create ChatRoomPage.tsx**

```tsx
// src/renderer/pages/chat/ChatRoomPage.tsx
import { useState } from 'react'
import { useChatRooms } from '../../hooks/useChatRooms'
import { useChat } from '../../hooks/useChat'
import { RoomList } from './RoomList'
import { MessageList } from './MessageList'
import { ChatInput } from './ChatInput'

// TODO: replace with real user/workspace selection
const DEFAULT_USER_ID = 'debug-user'
const DEFAULT_WORKSPACE_ID = 'debug-ws'

export default function ChatRoomPage() {
  const [selectedRoomId, setSelectedRoomId] = useState<string>()
  const { rooms, createRoom, deleteRoom } = useChatRooms(DEFAULT_USER_ID, DEFAULT_WORKSPACE_ID)
  const { messages, loading, isProcessing, status, sendMessage, cancelExecution } = useChat(selectedRoomId)

  const handleCreateRoom = async () => {
    const room = await createRoom()
    if (room) setSelectedRoomId(room.id)
  }

  const handleDeleteRoom = async (roomId: string) => {
    await deleteRoom(roomId)
    if (selectedRoomId === roomId) setSelectedRoomId(undefined)
  }

  const handleSend = (text: string) => {
    sendMessage(text, DEFAULT_USER_ID, DEFAULT_WORKSPACE_ID)
  }

  return (
    <div style={{ display: 'flex', height: 'calc(100vh - 60px)' }}>
      <RoomList
        rooms={rooms}
        selectedRoomId={selectedRoomId}
        onSelect={setSelectedRoomId}
        onCreate={handleCreateRoom}
        onDelete={handleDeleteRoom}
      />

      <div style={{ flex: 1, display: 'flex', flexDirection: 'column' }}>
        {selectedRoomId ? (
          <>
            <MessageList messages={messages} loading={loading} status={status} />
            <ChatInput
              onSend={handleSend}
              onCancel={cancelExecution}
              isProcessing={isProcessing}
            />
          </>
        ) : (
          <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--color-text-3)' }}>
            选择或创建一个对话开始聊天
          </div>
        )}
      </div>
    </div>
  )
}
```

- [ ] **Step 6: Commit**

```bash
git add src/renderer/pages/chat/
git commit -m "feat(chat): add ChatRoomPage UI components"
```

---

## Chunk 4: Routing & Cleanup

### Task 10: Update Router & Sider

**Files:**
- Modify: `src/renderer/router.tsx`
- Modify: `src/renderer/sider.tsx`
- Delete: `src/renderer/pages/debug/DebugPage.tsx`

- [ ] **Step 1: Update router.tsx**

Replace:
```typescript
import DebugPage from './pages/debug/DebugPage'
// ...
{ path: 'debug', Component: DebugPage },
```

With:
```typescript
import ChatRoomPage from './pages/chat/ChatRoomPage'
// ...
{ path: 'chat', Component: ChatRoomPage },
```

- [ ] **Step 2: Update sider.tsx**

In NAV_ITEMS, replace the existing debug link at bottom with a chat entry. Add `IconMessage` usage or import `IconSend` for the chat icon.

Replace the debug footer section:
```tsx
<div onClick={() => navigate('/debug')} className="sider-debug">
  <IconBug /> 调试 Agent
</div>
```

With:
```tsx
<div onClick={() => navigate('/chat')} className="sider-debug">
  <IconMessage /> 聊天室
</div>
```

Add `IconMessage` to the import from `@arco-design/web-react/icon` (already imported at top).

- [ ] **Step 3: Delete DebugPage**

Delete `src/renderer/pages/debug/DebugPage.tsx`

- [ ] **Step 4: Run typecheck**

```bash
npm run typecheck
```

- [ ] **Step 5: Run all tests**

```bash
npm test
```

- [ ] **Step 6: Commit**

```bash
git add src/renderer/router.tsx src/renderer/sider.tsx
git rm src/renderer/pages/debug/DebugPage.tsx
git commit -m "feat(chat): replace DebugPage with ChatRoomPage in routing"
```

### Task 11: Final Verification

- [ ] **Step 1: Run full test suite**

```bash
npm test
```

- [ ] **Step 2: Run typecheck**

```bash
npm run typecheck
```

- [ ] **Step 3: Build**

```bash
npx electron-vite build
```

- [ ] **Step 4: Start and verify**

```bash
npm run dev:rebuild
```

Verify:
- Chat room page loads at `/chat`
- Can create new rooms
- Can send messages (if LLM is configured)
- Tool calls appear as collapsible cards
- Sidebar shows "聊天室" link
- Old debug page is gone
