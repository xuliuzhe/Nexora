import type { ToolDefinition } from '../llm/types'
import type { ToolProgressEvent } from '../agent/types'

/** 主线程 → Worker */
export type WorkerInbound =
  | WorkerExecuteRequest
  | WorkerToolResponse

/** 向后兼容别名 */
export type WorkerRequest = WorkerInbound

export interface WorkerExecuteRequest {
  type: 'execute'
  taskId: string
  agentName: string
  agentConfig: {
    name: string
    description: string
    systemPrompt: string
    capabilities: string[]
    execution: 'main' | 'worker'
    tools?: string[]
    maxToolRounds?: number
  }
  task: {
    id: string
    type: string
    description: string
    input: Record<string, unknown>
    priority: number
  }
  context: {
    userId: string
    conversationId: string
    memories: string[]
    toolDefinitions?: ToolDefinition[]
  }
  llmConfig: {
    provider: string
    apiKeys: string[]
    baseUrl: string
    model: string
  }
}

export interface WorkerToolResponse {
  type: 'tool_response'
  taskId: string
  callId: string
  result: {
    success: boolean
    output: string
    truncated?: boolean
  }
}

/** Worker → 主线程 */
export type WorkerOutbound =
  | WorkerResultMessage
  | WorkerErrorMessage
  | WorkerToolRequest
  | WorkerProgressMessage

/** 向后兼容别名 */
export type WorkerResponse = WorkerOutbound

export interface WorkerResultMessage {
  type: 'result'
  taskId: string
  data: WorkerResult
}

export interface WorkerErrorMessage {
  type: 'error'
  taskId: string
  data: { message: string; stack?: string }
}

export interface WorkerToolRequest {
  type: 'tool_request'
  taskId: string
  callId: string
  toolName: string
  toolArgs: Record<string, unknown>
}

export interface WorkerProgressMessage {
  type: 'progress'
  taskId: string
  data: ToolProgressEvent
}

export interface WorkerResult {
  taskId: string
  agentName: string
  status: 'completed' | 'failed' | 'cancelled'
  output: string
  summary: string
  usage?: { promptTokens: number; completionTokens: number }
  durationMs: number
}
