export type ChatRole = 'user' | 'agent' | 'system'
export type ChatContentType = 'text' | 'tool_call' | 'tool_result' | 'status'

export interface ChatRoom {
  id: string
  userId: string
  workspaceId: string
  title: string
  agentId?: string
  agentName?: string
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
  agent_id: string | null
  agent_name: string | null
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
