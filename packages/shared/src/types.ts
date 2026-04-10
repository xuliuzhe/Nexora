// Agent
export interface AgentConfig {
  name: string
  displayName?: string // 显示名称（中文等）
  description: string
  skills: string[]
  model: "cheap" | "standard" | "expensive"
  tools?: string[]
}

export type AgentStatus = "idle" | "busy" | "online" | "offline"

// Channel
export interface ChannelFeishuConfig {
  appId: string   // 飞书机器人 App ID
  chatId: string  // 绑定的飞书群 ID
}

export interface Channel {
  _meta: true
  id: string
  name: string
  description?: string
  type: "channel" | "dm"
  members: string[]
  dmAgent?: string
  projectDir?: string // 绑定的项目目录，Agent 文件操作限制在此范围内
  feishu?: ChannelFeishuConfig // 飞书机器人绑定
  createdAt: string
  archived: boolean
}

// Message
export interface MessageAuthor {
  type: "user" | "agent" | "system"
  name: string
  displayName?: string
  description?: string
}

export type MessageType = "text" | "handoff" | "summary" | "system" | "delegate" | "delegate_result"

export interface ToolCallRecord {
  id: string
  toolName: string
  input: unknown
  output: string
  success: boolean
  timestamp: string
}

export interface MessageMetadata {
  handoffTo?: string
  handoffFrom?: string
  handoffReason?: string
  taskId?: string
  toolCalls?: ToolCallRecord[]
  // Delegation metadata
  delegatedBy?: string
  delegateDepth?: number
  fullTask?: string
  // Streaming metadata
  streaming?: boolean
}

export interface Message {
  id: string
  channelId: string
  threadId?: string
  author: MessageAuthor
  content: string
  messageType: MessageType
  mentions: string[]
  metadata?: MessageMetadata
  createdAt: string
}

// Task
export type TaskStatus =
  | "todo" | "executing" | "verifying" | "fixing"
  | "done" | "blocked" | "escalated"

export interface Task {
  id: string
  channelId: string
  title: string
  description: string
  acceptanceCriteria: string[]
  status: TaskStatus
  assignee?: string
  verifier?: string
  parentTaskId?: string
  dependsOn: string[]
  previousStatus?: string
  verifyCount: number
  maxVerifyAttempts: number
  evidence: string[]
  createdAt: string
  updatedAt: string
}

// WebSocket
export type WSMessage =
  | { type: "channel_message"; channelId: string; message: Message }
  | { type: "message_start"; channelId: string; messageId: string; author: MessageAuthor; threadId?: string }
  | { type: "message_delta"; channelId: string; messageId: string; delta: string }
  | { type: "message_complete"; channelId: string; messageId: string; content: string }
  | { type: "task_update"; channelId: string; task: Task }
  | { type: "agent_status"; agentName: string; status: AgentStatus }
  | { type: "handoff"; channelId: string; from: string; to: string; reason: string }
  | { type: "error"; channelId?: string; error: string }

// Thread
export interface ThreadSummary {
  parentMessage: {
    id: string
    content: string
    sender: { type: "user" | "agent"; name: string }
    createdAt: string
  }
  channelId: string
  channelName: string
  replyCount: number
  lastReplyAt: string
}

// Cost
export interface CostEntry {
  agentName: string
  channelId: string
  costUsd: number
  inputTokens: number
  outputTokens: number
  model: string
  timestamp: string
}
