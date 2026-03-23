export interface LLMMessage {
  role: 'system' | 'user' | 'assistant' | 'tool'
  content: string
  toolCalls?: ToolCall[]     // assistant 消息携带的工具调用
  toolCallId?: string        // tool 角色消息，对应 ToolCall.id
}

export interface LLMRequest {
  messages: LLMMessage[]
  model?: string
  temperature?: number
  maxTokens?: number
  stream?: boolean
  abortSignal?: AbortSignal
  tools?: ToolDefinition[]
  toolChoice?: 'auto' | 'none'
}

export interface LLMResponse {
  content: string
  model: string
  usage: TokenUsage
  finishReason: string
  toolCalls?: ToolCall[]
}

export interface TokenUsage {
  promptTokens: number
  completionTokens: number
}

/** 工具定义 — OpenAI 兼容格式 */
export interface ToolDefinition {
  type: 'function'
  function: {
    name: string
    description: string
    parameters: Record<string, unknown>  // JSON Schema
  }
}

/** LLM 返回的工具调用请求 */
export interface ToolCall {
  id: string
  type: 'function'
  function: {
    name: string
    arguments: string  // JSON 字符串
  }
}

export interface LLMStreamChunk {
  content: string
  done: boolean
}

export interface LLMClient {
  readonly provider: string
  chat(request: LLMRequest): Promise<LLMResponse>
  chatStream(request: LLMRequest): AsyncIterable<LLMStreamChunk>
}

export interface LLMClientConfig {
  provider: 'claude' | 'codeplan' | 'openai'
  apiKeys: string[]
  baseUrl: string
  defaultModel: string
  apiFormat?: 'openai' | 'claude'  // API 格式，用于支持代理
  maxRetries?: number
  retryDelay?: number
}
