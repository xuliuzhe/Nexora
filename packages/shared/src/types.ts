export type MessageRole = "user" | "assistant" | "system" | "tool";

export interface Message {
  role: MessageRole;
  content: string;
  toolCallId?: string;
  toolCalls?: ToolCall[];
}

export interface ToolCall {
  id: string;
  name: string;
  input: Record<string, unknown>;
}

export interface ToolResult {
  success: boolean;
  output: string;
  error?: string;
}

export interface LLMResponse {
  content: string;
  toolCalls?: ToolCall[];
  usage: { inputTokens: number; outputTokens: number };
  model: string;
  finishReason: string;
}

export type MemoryScope = "global" | "project" | "workflow" | "agent";
export type MemoryCategory = "preference" | "knowledge" | "experience";

export type ModelTier = "cheap" | "expensive";
export type AgentMemoryScope = "global" | "project" | "own";

export type WorkflowStepType = "script" | "tool" | "command" | "llm_decision";
export type WorkflowStepStatus = "pending" | "running" | "success" | "failed" | "skipped";
export type WorkflowRunStatus = "pending" | "running" | "success" | "failed" | "cancelled";

export interface WSMessage {
  type:
    | "llm_chunk"
    | "tool_start"
    | "tool_progress"
    | "tool_result"
    | "agent_event"
    | "workflow_step"
    | "channel_message"
    | "agent_status"
    | "task_update"
    | "done"
    | "error";
  taskId: string;
  timestamp: number;
  data: unknown;
}

// ---------------------------------------------------------------------------
// Channel model
// ---------------------------------------------------------------------------

export type ChannelType = "channel" | "dm";

export interface ChannelMeta {
  _meta: true;
  id: string;
  name: string;
  type: ChannelType;
  description?: string;
  members: string[];
  createdAt: string;
  archived?: boolean;
}

export interface ChannelMessage {
  id: string;
  channelId: string;
  parentId?: string;
  sender: { type: "user" | "agent"; name: string };
  content: string;
  mentions: string[];
  role: MessageRole;
  createdAt: string;
  replyCount?: number;
}

// ---------------------------------------------------------------------------
// Thread model
// ---------------------------------------------------------------------------

export interface ThreadSummary {
  parentMessage: {
    id: string;
    content: string; // truncated to 100 chars
    sender: { type: "user" | "agent"; name: string };
    createdAt: string;
  };
  channelId: string;
  channelName: string;
  replyCount: number;
  lastReplyAt: string; // ISO timestamp of last reply
}

// ---------------------------------------------------------------------------
// Task model
// ---------------------------------------------------------------------------

export type TaskStatus = "todo" | "in_progress" | "in_review" | "done";

export interface Task {
  id: number;
  channelId: string;
  status: TaskStatus;
  description: string;
  assignee?: string;
  sourceMessageId?: string;
  createdAt: string;
  updatedAt: string;
}

// ---------------------------------------------------------------------------
// Agent status
// ---------------------------------------------------------------------------

export type AgentStatus = "online" | "busy" | "offline";
