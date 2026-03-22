# Chat Room Feature Design Spec

## Goal
Replace the existing DebugPage with a full-featured chat room where users can real-time chat with Agents and observe their operations (tool calls, execution status) in a single conversation flow.

## Key Decisions
- **Approach**: New chat engine (independent tables, event bus, IPC channels)
- **Replaces**: DebugPage (`/debug` → `/chat`)
- **Message flow**: Single timeline — user messages, Agent replies, tool call cards all in one stream
- **Persistence**: Chat rooms and messages saved to SQLite, support history
- **Visibility**: Medium detail — tool calls shown as expandable cards (tool name, args, result)

---

## 1. Data Model

### 1.1 Database Tables

```sql
CREATE TABLE chat_rooms (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  workspace_id TEXT NOT NULL,
  title TEXT DEFAULT 'New Chat',
  created_at INTEGER NOT NULL DEFAULT (unixepoch()),
  updated_at INTEGER NOT NULL DEFAULT (unixepoch())
);

CREATE TABLE chat_messages (
  id TEXT PRIMARY KEY,
  room_id TEXT NOT NULL REFERENCES chat_rooms(id),
  role TEXT NOT NULL CHECK(role IN ('user', 'agent', 'system')),
  agent_name TEXT,
  content_type TEXT NOT NULL CHECK(content_type IN ('text', 'tool_call', 'tool_result', 'status')),
  content TEXT NOT NULL,
  parent_id TEXT,
  created_at INTEGER NOT NULL DEFAULT (unixepoch())
);

CREATE INDEX idx_chat_messages_room ON chat_messages(room_id, created_at);
CREATE INDEX idx_chat_rooms_user ON chat_rooms(user_id, workspace_id);
```

### 1.2 TypeScript Types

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
```

---

## 2. Main Process Architecture

### 2.1 ChatRepo

`src/main/database/repositories/chatRepo.ts`

Repository for chat_rooms and chat_messages tables.

Methods:
- `createRoom(userId, workspaceId, title?) → ChatRoom`
- `getRooms(userId, workspaceId) → ChatRoom[]`
- `getRoom(roomId) → ChatRoom | undefined`
- `updateRoomTitle(roomId, title)`
- `deleteRoom(roomId)`
- `addMessage(msg: Omit<ChatMessage, 'id' | 'createdAt'>) → ChatMessage`
- `getMessages(roomId, limit=50, before?: number) → ChatMessage[]`
- `getLatestMessage(roomId) → ChatMessage | undefined`

Content field stored as JSON string in DB, parsed on read.

### 2.2 ChatService

`src/main/chat/ChatService.ts`

Orchestrates the chat flow: receives user input, invokes CoordinatorAgent, captures all events, persists messages.

```typescript
class ChatService {
  constructor(
    private chatRepo: ChatRepo,
    private coordinatorFactory: CoordinatorFactory,
    private emitter: ChatEventEmitter
  )

  // User sends a message
  async sendMessage(roomId: string, text: string, userId: string, workspaceId: string): Promise<void>

  // Create a new chat room
  createRoom(userId: string, workspaceId: string, title?: string): ChatRoom

  // Get room list
  getRooms(userId: string, workspaceId: string): ChatRoom[]

  // Get message history
  getHistory(roomId: string, limit?: number, before?: number): ChatMessage[]
}
```

**sendMessage flow:**
1. Save user message to DB (`role: 'user', contentType: 'text'`)
2. Emit user message event to renderer
3. Emit status message (`thinking`)
4. Get/create Coordinator for this user
5. Call `coordinator.handleMessage(text, context)` with callbacks:
   - `onToolCall(toolName, args)` → save + emit `tool_call` message
   - `onToolResult(toolName, result)` → save + emit `tool_result` message
   - `onProgress(event)` → emit status updates
6. Save agent response to DB (`role: 'agent', contentType: 'text'`)
7. Emit agent response + status(`completed`) to renderer

### 2.3 ChatEventEmitter

`src/main/chat/ChatEventEmitter.ts`

Thin wrapper that sends chat events to the renderer via `emitToRenderer`.

```typescript
class ChatEventEmitter {
  emitMessage(msg: ChatMessage): void
  // → emitToRenderer(IPC.CHAT_EVENT, { type: 'message', data: msg })

  emitStatus(roomId: string, status: StatusContent): void
  // → emitToRenderer(IPC.CHAT_EVENT, { type: 'status', roomId, data: status })
}
```

---

## 3. IPC Channels

Add to `src/shared/ipcChannels.ts`:

```typescript
// Chat room
CHAT_ROOM_LIST: 'chat:room:list'       // (userId, workspaceId) → ChatRoom[]
CHAT_ROOM_CREATE: 'chat:room:create'   // (userId, workspaceId, title?) → ChatRoom
CHAT_ROOM_DELETE: 'chat:room:delete'   // (roomId) → void
CHAT_HISTORY: 'chat:history'           // (roomId, limit?, before?) → ChatMessage[]
CHAT_SEND: 'chat:send'                 // (roomId, text, userId, workspaceId) → void
CHAT_CANCEL: 'chat:cancel'            // (roomId) → void

// Events (renderer listens)
CHAT_EVENT: 'event:chat'              // ChatEvent pushed to renderer
```

### 3.1 ChatBridge

`src/main/bridge/chatBridge.ts`

Registers IPC handlers that delegate to ChatService.

---

## 4. Renderer Architecture

### 4.1 Route Change

Replace `/debug` → `/chat` in router.tsx and sider.tsx.

### 4.2 Page: ChatRoomPage

`src/renderer/pages/chat/ChatRoomPage.tsx`

Layout:
```
┌──────────────────────────────────────────────┐
│  Room List (left sidebar, 240px)  │  Chat    │
│  ┌──────────────────────────────┐ │  Area    │
│  │ + New Chat                   │ │          │
│  │ ─────────────────────────── │ │  ┌──────┐│
│  │ 🟢 Research Task            │ │  │ msgs ││
│  │    Agent: completed          │ │  │ ...  ││
│  │ 💬 Code Review              │ │  │      ││
│  │    User: fix the bug...      │ │  │      ││
│  │                              │ │  └──────┘│
│  └──────────────────────────────┘ │  ┌──────┐│
│                                   │  │input ││
│                                   │  └──────┘│
└──────────────────────────────────────────────┘
```

Components:
- **RoomList** — left sidebar, lists chat rooms with latest message preview
- **MessageList** — scrollable message timeline
- **MessageBubble** — renders one message, variant by contentType:
  - `text` (user): right-aligned bubble
  - `text` (agent): left-aligned bubble with agent name badge
  - `tool_call`: collapsible card showing tool name + args
  - `tool_result`: result card (green=success, red=fail), linked to tool_call
  - `status`: inline status indicator (thinking spinner, completed check, etc.)
- **ChatInput** — text input + send button + cancel button (visible during agent execution)

### 4.3 Hooks

`src/renderer/hooks/useChat.ts`

```typescript
function useChat(roomId: string) {
  // Load history via useIpc(CHAT_HISTORY, roomId)
  // Subscribe to CHAT_EVENT for real-time updates
  // Merge history + live events into single message list
  // Return: { messages, sendMessage, cancelExecution, isProcessing }
}
```

`src/renderer/hooks/useChatRooms.ts`

```typescript
function useChatRooms(userId: string, workspaceId: string) {
  // Load rooms via useIpc(CHAT_ROOM_LIST, [userId, workspaceId])
  // Return: { rooms, createRoom, deleteRoom, refresh }
}
```

---

## 5. Integration with Agent System

The ChatService is the bridge between the chat UI and the existing Agent infrastructure.

**Key integration point**: `CoordinatorAgent.handleMessage()` already does intent classification and agent dispatch. ChatService wraps this call and intercepts progress events.

**Tool progress capture**: The existing `onProgress` callback in CoordinatorAgent already emits `ToolProgressEvent`. ChatService converts these into `ChatMessage` objects (`tool_call` and `tool_result` types).

**No changes needed** to CoordinatorAgent, SubAgent, WorkerPool, or the tool system. ChatService is a new consumer layer on top of the existing agent execution pipeline.

---

## 6. Migration

Schema version bump (v2 → v3). Migration:
1. Create `chat_rooms` table
2. Create `chat_messages` table with indexes
3. Remove debug-related event handling (replaced by chat events)

---

## 7. Files Created/Modified

### New Files
- `src/main/chat/types.ts` — Chat type definitions
- `src/main/chat/ChatService.ts` — Chat orchestration service
- `src/main/chat/ChatEventEmitter.ts` — Event emitter to renderer
- `src/main/database/repositories/chatRepo.ts` — DB repository
- `src/main/bridge/chatBridge.ts` — IPC bridge
- `src/renderer/pages/chat/ChatRoomPage.tsx` — Main chat page
- `src/renderer/pages/chat/RoomList.tsx` — Room list sidebar
- `src/renderer/pages/chat/MessageList.tsx` — Message timeline
- `src/renderer/pages/chat/MessageBubble.tsx` — Message renderer
- `src/renderer/pages/chat/ChatInput.tsx` — Input component
- `src/renderer/hooks/useChat.ts` — Chat message hook
- `src/renderer/hooks/useChatRooms.ts` — Room list hook
- `tests/unit/chat/chatRepo.test.ts` — Repo tests
- `tests/unit/chat/chatService.test.ts` — Service tests

### Modified Files
- `src/shared/ipcChannels.ts` — Add CHAT_* channels
- `src/main/database/migrations.ts` — Add v3 migration
- `src/main/bootstrap.ts` — Wire ChatService
- `src/main/bridge/index.ts` — Register chatBridge
- `src/renderer/router.tsx` — Replace /debug with /chat
- `src/renderer/sider.tsx` — Update nav item

### Deleted Files
- `src/renderer/pages/debug/DebugPage.tsx` — Replaced by ChatRoomPage
