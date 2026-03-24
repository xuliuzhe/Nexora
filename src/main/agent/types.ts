import type { LLMClient, TokenUsage } from '../llm/types'
import type { ToolRegistry } from '../tool/ToolRegistry'
import type { ToolResult } from '../tool/types'

export interface AgentTask {
  id: string
  type: string
  description: string
  input: Record<string, unknown>
  priority: number
  parentTaskId?: string
  dependsOn?: string[]
  abortController?: AbortController
}

export interface AgentTaskResult {
  taskId: string
  agentName: string
  status: 'completed' | 'failed' | 'cancelled' | 'needs_collaboration'
  output: string
  summary: string
  artifacts?: Record<string, unknown>
  collaborationRequest?: {
    targetAgent: string
    message: string
    context: Record<string, unknown>
  }
  usage?: TokenUsage
  durationMs: number
}

export interface AgentConfig {
  name: string
  description: string
  systemPrompt: string
  capabilities: string[]
  llmModel?: string
  execution: 'main' | 'worker'
  tools?: string[]
  maxToolRounds?: number
}

export interface AgentContext {
  userId: string
  workspaceId: string
  conversationId: string
  llmClient: LLMClient
  memories: string[]
  abortSignal?: AbortSignal
  toolRegistry?: ToolRegistry
  toolExecutor?: ToolExecutorFn
  onProgress?: (event: ToolProgressEvent) => void
  workingDir?: string
  targetAgent?: string
}

export type AgentEventType =
  | 'task.started'
  | 'task.progress'
  | 'task.completed'
  | 'task.failed'
  | 'task.cancelled'
  | 'collaboration.request'
  | 'collaboration.response'
  | 'task.assign'
  | 'task.report'
  | 'collab.request'
  | 'collab.data'
  | 'collab.response'
  | 'broadcast.context'
  | 'broadcast.cancel'

export interface AgentEvent {
  type: AgentEventType
  agentName: string
  taskId: string
  data: unknown
  timestamp: number
  /** 发送方 Agent 名称 */
  source?: string
  /** 接收方（'*' 表示广播） */
  target?: string
}

export type ToolExecutorFn = (
  toolName: string,
  args: Record<string, unknown>
) => Promise<ToolResult>

export interface ToolProgressEvent {
  taskId: string
  agentName: string
  round: number
  totalRounds: number
  toolName: string
  toolArgs: Record<string, unknown>
  status: 'calling' | 'executed' | 'error'
  result?: string
  error?: string
}
