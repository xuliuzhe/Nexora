# Tool Use 基础能力设计

> 日期: 2026-03-20
> 状态: 待实现
> 方案: 方案 A — LLM 层增量扩展

## 概述

为 Nexora 的 Agent 系统补充 Tool Use 能力，使 Agent 从"纯文本生成"进化为"能执行实际操作"。Agent 可调用 shell 命令、操作文件、发送 HTTP 请求，LLM 通过 OpenAI 兼容的 tools/tool_calls 协议驱动工具调用循环。

### 设计决策

| 决策点 | 选择 | 理由 |
|--------|------|------|
| API 格式 | OpenAI 兼容 (tools/tool_calls) | 兼容 Claude/DeepSeek/Qwen 等所有主流 LLM |
| 第一批工具 | Shell + 文件 + HTTP | 覆盖最常用场景 |
| 执行位置 | 主进程 + Worker 线程 | 完整支持两种 Agent 模式 |
| 安全策略 | 自动执行 (YOLO) | 开发阶段优先效率，后续可加分级确认 |
| 进度展示 | 实时推送 | 每轮 Tool Use 推送状态到渲染进程 |

### 核心原则

- **向后兼容**: 不传 `tools` 时所有行为与改造前完全一致
- **不用工具的 Agent 零影响**: SummaryAgent 等纯文本 Agent 完全不受影响
- **工具按 Agent 分配**: 通过 `AgentConfig.tools` 声明可用工具列表

---

## 1. LLM 类型扩展

文件: `src/main/llm/types.ts`

### 新增类型

```typescript
/** 工具定义 — OpenAI 兼容格式，传给 LLM */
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
  id: string              // tool_call_id，回传时必须匹配
  type: 'function'
  function: {
    name: string
    arguments: string     // JSON 字符串
  }
}
```

### 修改类型

```typescript
export interface LLMMessage {
  role: 'system' | 'user' | 'assistant' | 'tool'  // 新增 'tool' 角色
  content: string               // 保持 string（不改为 string | null），避免波及全部调用方
  toolCalls?: ToolCall[]        // assistant 消息携带的工具调用
  toolCallId?: string           // tool 角色消息需要，对应 ToolCall.id
}

export interface LLMRequest {
  messages: LLMMessage[]
  model?: string
  temperature?: number
  maxTokens?: number
  stream?: boolean
  abortSignal?: AbortSignal
  tools?: ToolDefinition[]      // 新增：可用工具列表
  toolChoice?: 'auto' | 'none' // 新增：工具选择策略
}

export interface LLMResponse {
  content: string               // 保持 string（不改为 string | null）
  model: string                 // parseResponse 内部做 ?? '' 兜底
  usage: TokenUsage
  finishReason: string          // 'stop' | 'tool_calls' | 'length'
  toolCalls?: ToolCall[]        // 新增：LLM 请求调用的工具
}
```

**类型兼容性策略**: `LLMMessage.content` 和 `LLMResponse.content` 保持 `string` 不变。
当 LLM 返回仅含 tool_calls 的 assistant 消息时，`parseResponse` 内部做 `content ?? ''` 兜底。
这样 IntentClassifier、TaskDispatcher、MemorySummarizer、chatStreamWithFallback 等所有现有调用方零改动。

---

## 2. 工具注册表与内置工具

### 2.1 核心接口

文件: `src/main/tool/types.ts`

```typescript
export interface ToolExecutor {
  definition: ToolDefinition
  execute(args: Record<string, unknown>, context: ToolContext): Promise<ToolResult>
}

export interface ToolContext {
  workingDir: string
  abortSignal?: AbortSignal
  timeout?: number              // 默认 30000ms
  onProgress?: (msg: string) => void
}

export interface ToolResult {
  success: boolean
  output: string                // 传回 LLM 的文本，截断到 maxOutputLength
  truncated?: boolean
}
```

### 2.2 工具注册表

文件: `src/main/tool/ToolRegistry.ts`

```typescript
export class ToolRegistry {
  private tools = new Map<string, ToolExecutor>()

  register(executor: ToolExecutor): void
  get(name: string): ToolExecutor | undefined
  getDefinitions(names?: string[]): ToolDefinition[]
  list(): string[]
}
```

- `register()`: 以 `definition.function.name` 为 key 存储
- `getDefinitions(names)`: 传入 Agent 的 `config.tools` 列表，返回对应的 `ToolDefinition[]`
- 无 names 参数时返回全部

### 2.3 内置工具

#### run_command

文件: `src/main/tool/builtin/RunCommandTool.ts`

```typescript
definition: {
  type: 'function',
  function: {
    name: 'run_command',
    description: '在系统 shell 中执行命令。可用于安装依赖、运行脚本、git 操作等。',
    parameters: {
      type: 'object',
      properties: {
        command: { type: 'string', description: '要执行的 shell 命令' },
        workingDir: { type: 'string', description: '工作目录（可选，默认项目根目录）' }
      },
      required: ['command']
    }
  }
}
```

执行逻辑:
- `child_process.spawn(command, { shell: true, cwd, timeout })`
- 合并 stdout + stderr
- 输出截断到 `MAX_OUTPUT_LENGTH`（默认 8000 字符）
- 返回 exit code + 输出文本
- 超时时 kill 进程并返回错误

#### file_operation

文件: `src/main/tool/builtin/FileOperationTool.ts`

```typescript
definition: {
  type: 'function',
  function: {
    name: 'file_operation',
    description: '文件系统操作：读取、写入、追加、列目录。',
    parameters: {
      type: 'object',
      properties: {
        operation: { type: 'string', enum: ['read', 'write', 'append', 'list'] },
        path: { type: 'string', description: '文件或目录路径' },
        content: { type: 'string', description: '写入/追加的内容（read/list 时忽略）' },
        encoding: { type: 'string', description: '编码，默认 utf-8' }
      },
      required: ['operation', 'path']
    }
  }
}
```

执行逻辑:
- `read`: `fs.readFile`，截断到 `MAX_OUTPUT_LENGTH`
- `write`: `fs.writeFile`，自动创建父目录 (`fs.mkdir({ recursive: true })`)
- `append`: `fs.appendFile`
- `list`: `fs.readdir`，递归 1 层，显示文件名、大小、类型

#### http_request

文件: `src/main/tool/builtin/HttpRequestTool.ts`

```typescript
definition: {
  type: 'function',
  function: {
    name: 'http_request',
    description: '发送 HTTP 请求。可用于调用外部 API、获取网页内容等。',
    parameters: {
      type: 'object',
      properties: {
        url: { type: 'string', description: '请求 URL' },
        method: { type: 'string', enum: ['GET', 'POST', 'PUT', 'DELETE', 'PATCH'] },
        headers: { type: 'object', description: '请求头（可选）' },
        body: { type: 'string', description: '请求体（可选）' }
      },
      required: ['url']
    }
  }
}
```

执行逻辑:
- `fetch(url, { method, headers, body, signal })`
- 超时 30s
- 返回 `status` + headers 摘要 + body（截断到 `MAX_OUTPUT_LENGTH`）

### 2.4 安全边界

| 参数 | 默认值 | 说明 |
|------|--------|------|
| 命令超时 | 30s | `child_process.spawn` 的 timeout 参数 |
| 输出截断 | 8000 字符 | 约 2000 token，防止 LLM 上下文爆炸 |
| 最大循环轮次 | 20 | Tool Use 循环上限，防无限循环 |
| HTTP 超时 | 30s | fetch 的 AbortSignal 超时 |

### 2.5 目录结构

```
src/main/tool/
├── types.ts
├── ToolRegistry.ts
└── builtin/
    ├── RunCommandTool.ts
    ├── FileOperationTool.ts
    └── HttpRequestTool.ts
```

---

## 3. Agent 执行循环改造

### 3.1 AgentConfig 扩展

文件: `src/main/agent/types.ts`

```typescript
export interface AgentConfig {
  name: string
  description: string
  systemPrompt: string
  capabilities: string[]
  llmModel?: string
  execution: 'main' | 'worker'
  tools?: string[]              // 可用工具名列表，undefined 表示不用工具
  maxToolRounds?: number        // 最大循环轮次，默认 20
}

export interface AgentContext {
  userId: string
  workspaceId: string
  conversationId: string
  llmClient: LLMClient
  memories: string[]
  abortSignal?: AbortSignal
  toolRegistry?: ToolRegistry             // 主进程模式下注入
  toolExecutor?: ToolExecutorFn           // Worker 模式下注入
  onProgress?: (event: ToolProgressEvent) => void
  workingDir?: string                     // 工具执行的工作目录，默认 process.cwd()
}

/** Worker 模式的工具执行委托函数 */
export type ToolExecutorFn = (
  toolName: string,
  args: Record<string, unknown>
) => Promise<ToolResult>

/** 工具调用进度事件 */
export interface ToolProgressEvent {
  taskId: string                // IPC 推送到渲染进程时需要，用于过滤
  agentName: string
  round: number
  totalRounds: number
  toolName: string
  toolArgs: Record<string, unknown>
  status: 'calling' | 'executed' | 'error'
  result?: string
  error?: string
}
```

### 3.2 SubAgent.run() 改造

文件: `src/main/agent/SubAgent.ts`

将 `run()` 从抽象方法改为带默认 Tool Use 循环的具体方法。各 Agent 子类删除 `run()` override（行为完全由 `config.tools` 驱动）。

```typescript
protected async run(task: AgentTask, context: AgentContext): Promise<AgentTaskResult> {
  const messages = this.buildMessages(task, context)
  const toolDefs = this.resolveTools(context)
  const maxRounds = this.config.maxToolRounds ?? 20
  let totalUsage: TokenUsage = { promptTokens: 0, completionTokens: 0 }

  for (let round = 0; round < maxRounds; round++) {
    const response = await context.llmClient.chat({
      messages,
      tools: toolDefs.length > 0 ? toolDefs : undefined,
      temperature: 0.3,
      abortSignal: context.abortSignal
    })
    totalUsage.promptTokens += response.usage.promptTokens
    totalUsage.completionTokens += response.usage.completionTokens

    // 无 tool_calls → 完成
    if (response.finishReason !== 'tool_calls' || !response.toolCalls?.length) {
      return {
        taskId: task.id,
        agentName: this.config.name,
        status: 'completed',
        output: response.content,
        summary: `${this.config.name} 完成: ${task.description.slice(0, 50)}...`,
        usage: totalUsage,
        durationMs: 0
      }
    }

    // 追加 assistant 消息（含 tool_calls）
    messages.push({
      role: 'assistant',
      content: response.content,
      toolCalls: response.toolCalls
    })

    // 逐个执行工具（参数只解析一次）
    for (const toolCall of response.toolCalls) {
      const args = JSON.parse(toolCall.function.arguments)
      context.onProgress?.({
        taskId: task.id, agentName: this.config.name,
        round, totalRounds: maxRounds,
        toolName: toolCall.function.name, toolArgs: args,
        status: 'calling'
      })

      const result = await this.executeTool(toolCall.function.name, args, context)

      context.onProgress?.({
        taskId: task.id, agentName: this.config.name,
        round, totalRounds: maxRounds,
        toolName: toolCall.function.name, toolArgs: args,
        status: result.success ? 'executed' : 'error',
        result: result.output,
        error: result.success ? undefined : result.output
      })

      messages.push({
        role: 'tool',
        toolCallId: toolCall.id,
        content: result.output
      })
    }
  }

  // 超过最大轮次
  return {
    taskId: task.id,
    agentName: this.config.name,
    status: 'completed',
    output: '已达到最大工具调用轮次。',
    summary: `${this.config.name} 达到最大轮次`,
    usage: totalUsage,
    durationMs: 0
  }
}
```

辅助方法:

```typescript
/** 根据 config.tools 从 registry 获取工具定义 */
private resolveTools(context: AgentContext): ToolDefinition[] {
  if (!this.config.tools?.length) return []
  if (context.toolRegistry) {
    return context.toolRegistry.getDefinitions(this.config.tools)
  }
  return []  // Worker 模式下定义在 LLM 请求侧单独处理
}

/** 执行单个工具调用 — 参数只解析一次，避免重复 JSON.parse */
private async executeTool(
  toolName: string, args: Record<string, unknown>, context: AgentContext
): Promise<ToolResult> {
  if (context.toolRegistry) {
    const executor = context.toolRegistry.get(toolName)
    if (!executor) return { success: false, output: `未知工具: ${toolName}` }
    return executor.execute(args, {
      workingDir: context.workingDir ?? process.cwd(),  // 优先用 context 中的工作目录
      abortSignal: context.abortSignal,
      timeout: 30_000
    })
  }

  if (context.toolExecutor) {
    return context.toolExecutor(toolName, args)
  }

  return { success: false, output: '无可用工具执行器' }
}
```

### 3.3 子类 Agent 简化

CodingAgent、FileAgent、ResearchAgent 删除 `run()` override，只保留构造函数配置。

> **注意**: CodingAgent 现有的 `useOpenClaw` 构造参数被有意删除（该参数未实际使用过）。

```typescript
// CodingAgent
export class CodingAgent extends SubAgent {
  constructor(bus: AgentBus) {
    super({
      name: 'coding',
      description: '编写、修改、审查代码',
      systemPrompt: `你是一个专业的编码助手。...（现有 prompt）
你可以使用工具来执行命令和操作文件。当需要创建或修改代码时，直接使用工具完成。`,
      capabilities: ['coding', 'review', 'refactor'],
      execution: 'worker',
      tools: ['run_command', 'file_operation']
    }, bus)
  }
  // 不再需要 run() — 使用 SubAgent 默认的 Tool Use 循环
}

// FileAgent
export class FileAgent extends SubAgent {
  constructor(bus: AgentBus) {
    super({
      name: 'file',
      description: '文件读写、目录操作、大文件处理',
      systemPrompt: `你是一个文件操作助手。...
你可以使用工具直接读写文件和执行命令。`,
      capabilities: ['file-read', 'file-write', 'file-search'],
      execution: 'worker',
      tools: ['file_operation', 'run_command']
    }, bus)
  }
}

// ResearchAgent
export class ResearchAgent extends SubAgent {
  constructor(bus: AgentBus) {
    super({
      name: 'research',
      description: '搜索资料、调研最佳实践、技术选型分析',
      systemPrompt: `你是一个专业的调研助手。...
你可以使用 http_request 工具获取网页内容和调用 API。`,
      capabilities: ['research', 'analysis', 'comparison'],
      execution: 'main',
      tools: ['http_request']
    }, bus)
  }
}

// SummaryAgent — 完全不变
```

### 3.4 SubAgent 基类变化

`run()` 从 `protected abstract` 改为 `protected`（有默认实现）。子类仍可 override 以实现自定义逻辑。`buildMessages()` 不变。

> **执行路径澄清**: 主进程 Agent 走 `SubAgent.run()` → 直接使用 `context.toolRegistry` 执行工具。
> Worker Agent 走 `WorkerPool.run()` → `AgentWorkerEntry`（独立的 Tool Use 循环） → 通过 `postMessage` 委托主进程执行工具。
> `SubAgent.run()` 中的 `resolveTools()` 在无 `toolRegistry` 时返回空数组，这不影响 Worker Agent，因为它们不会走此路径。

---

## 4. Worker 线程 Tool Use 协议

### 4.1 WorkerProtocol 扩展

文件: `src/main/worker/WorkerProtocol.ts`

```typescript
/** 主线程 → Worker */
export type WorkerInbound =
  | WorkerExecuteRequest
  | WorkerToolResponse

/** 向后兼容别名 — 现有代码中 import { WorkerRequest } 不需要改 */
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
    tools?: string[]                  // 新增
    maxToolRounds?: number            // 新增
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
    toolDefinitions?: ToolDefinition[]  // 新增：主进程预解析好的工具定义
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
```

### 4.2 AgentWorkerEntry 改造

文件: `src/main/worker/AgentWorkerEntry.ts`

核心改动: 从单次 LLM 调用改为 Tool Use 循环，工具执行通过 `postMessage` 委托主进程。

```typescript
import { parentPort } from 'worker_threads'
import { randomUUID } from 'crypto'

// 工具调用等待队列
const pendingToolCalls = new Map<string, (result: ToolResult) => void>()

// 监听主进程消息（包括 execute 和 tool_response）
parentPort?.on('message', async (msg) => {
  if (msg.type === 'tool_response') {
    const resolve = pendingToolCalls.get(msg.callId)
    if (resolve) {
      pendingToolCalls.delete(msg.callId)
      resolve(msg.result)
    }
    return
  }

  if (msg.type === 'execute') {
    await handleExecute(msg)
  }
})

// 通过 postMessage 委托主进程执行工具（带 60s 超时保护）
const TOOL_EXECUTOR_TIMEOUT = 60_000

async function toolExecutor(
  taskId: string, toolName: string, args: Record<string, unknown>
): Promise<ToolResult> {
  const callId = randomUUID()
  return new Promise((resolve) => {
    const timer = setTimeout(() => {
      pendingToolCalls.delete(callId)
      resolve({ success: false, output: `工具 ${toolName} 执行超时 (${TOOL_EXECUTOR_TIMEOUT / 1000}s)` })
    }, TOOL_EXECUTOR_TIMEOUT)

    pendingToolCalls.set(callId, (result) => {
      clearTimeout(timer)
      resolve(result)
    })
    parentPort!.postMessage({
      type: 'tool_request', taskId, callId, toolName, toolArgs: args
    })
  })
}

async function handleExecute(request: WorkerExecuteRequest) {
  const startTime = Date.now()
  const taskId = request.taskId

  try {
    const llmClient = await createWorkerLLMClient(request.llmConfig)
    const messages = buildInitialMessages(request)
    const toolDefs = request.context.toolDefinitions ?? []
    const maxRounds = request.agentConfig.maxToolRounds ?? 20
    let totalUsage = { promptTokens: 0, completionTokens: 0 }

    for (let round = 0; round < maxRounds; round++) {
      const response = await llmClient.chat({
        messages,
        tools: toolDefs.length > 0 ? toolDefs : undefined,
        temperature: 0.3
      })
      totalUsage.promptTokens += response.usage.promptTokens
      totalUsage.completionTokens += response.usage.completionTokens

      if (!response.toolCalls?.length) {
        parentPort!.postMessage({
          type: 'result', taskId,
          data: {
            taskId, agentName: request.agentName,
            status: 'completed',
            output: response.content ?? '',
            summary: `${request.agentName} 完成: ${request.task.description.slice(0, 50)}...`,
            usage: totalUsage,
            durationMs: Date.now() - startTime
          }
        })
        return
      }

      messages.push({
        role: 'assistant', content: response.content, toolCalls: response.toolCalls
      })

      for (const tc of response.toolCalls) {
        const args = JSON.parse(tc.function.arguments)
        parentPort!.postMessage({
          type: 'progress', taskId,
          data: { round, totalRounds: maxRounds, toolName: tc.function.name, toolArgs: args, status: 'calling' }
        })

        const result = await toolExecutor(taskId, tc.function.name, args)

        parentPort!.postMessage({
          type: 'progress', taskId,
          data: {
            round, totalRounds: maxRounds,
            toolName: tc.function.name, toolArgs: args,
            status: result.success ? 'executed' : 'error',
            result: result.output
          }
        })

        messages.push({ role: 'tool', toolCallId: tc.id, content: result.output })
      }
    }

    // 超过最大轮次
    parentPort!.postMessage({
      type: 'result', taskId,
      data: {
        taskId, agentName: request.agentName,
        status: 'completed',
        output: '已达到最大工具调用轮次。',
        summary: `${request.agentName} 达到最大轮次`,
        usage: totalUsage,
        durationMs: Date.now() - startTime
      }
    })
  } catch (err: any) {
    parentPort!.postMessage({
      type: 'error', taskId,
      data: { message: err.message, stack: err.stack }
    })
  }
}
```

LLM Client 在 Worker 中的 Tool Use 适配（Anthropic SDK）:

```typescript
async function createWorkerLLMClient(config) {
  return {
    async chat(params) {
      const { default: Anthropic } = await import('@anthropic-ai/sdk')
      const client = new Anthropic({ apiKey: config.apiKeys[0], baseURL: config.baseUrl })

      const { system, messages } = convertMessages(params.messages)
      const anthropicTools = params.tools?.map(t => ({
        name: t.function.name,
        description: t.function.description,
        input_schema: t.function.parameters
      }))

      const response = await client.messages.create({
        model: config.model, max_tokens: params.maxTokens ?? 4096,
        system, messages,
        tools: anthropicTools?.length ? anthropicTools : undefined,
        temperature: params.temperature
      })

      const textContent = response.content.filter(c => c.type === 'text').map(c => c.text).join('')
      const toolCalls = response.content.filter(c => c.type === 'tool_use').map(c => ({
        id: c.id, type: 'function',
        function: { name: c.name, arguments: JSON.stringify(c.input) }
      }))

      return {
        content: textContent || '',     // 兜底为空字符串
        usage: { promptTokens: response.usage.input_tokens, completionTokens: response.usage.output_tokens },
        finishReason: response.stop_reason === 'tool_use' ? 'tool_calls' : 'stop',
        toolCalls: toolCalls.length > 0 ? toolCalls : undefined
      }
    }
  }
}

function convertMessages(messages) {
  const systemParts = []
  const converted = []
  for (const m of messages) {
    if (m.role === 'system') {
      systemParts.push(m.content)
    } else if (m.role === 'tool') {
      converted.push({
        role: 'user',
        content: [{ type: 'tool_result', tool_use_id: m.toolCallId, content: m.content }]
      })
    } else if (m.role === 'assistant' && m.toolCalls?.length) {
      const content = []
      if (m.content) content.push({ type: 'text', text: m.content })
      for (const tc of m.toolCalls) {
        content.push({ type: 'tool_use', id: tc.id, name: tc.function.name, input: JSON.parse(tc.function.arguments) })
      }
      converted.push({ role: 'assistant', content })
    } else {
      converted.push({ role: m.role, content: m.content })
    }
  }
  return { system: systemParts.join('\n\n'), messages: converted }
}
```

### 4.3 WorkerPool 主进程侧改造

文件: `src/main/worker/WorkerPool.ts`

新增:
- 构造函数接收 `ToolRegistry`
- `onMessage` 处理 `tool_request` 和 `progress` 类型
- `handleToolRequest()` 方法

```typescript
export class WorkerPool {
  private toolRegistry?: ToolRegistry
  private progressHandler?: (event: ToolProgressEvent) => void

  constructor(
    poolSize: number,
    llmConfig: { ... },
    workerPath?: string,
    toolRegistry?: ToolRegistry
  ) {
    // ...
    this.toolRegistry = toolRegistry
  }

  setProgressHandler(handler: (event: ToolProgressEvent) => void): void {
    this.progressHandler = handler
  }

  // run() 方法改造：传入 toolDefinitions
  async run(agent: SubAgent, task: AgentTask, context: AgentContext): Promise<AgentTaskResult> {
    const toolDefs = this.toolRegistry && agent.config.tools
      ? this.toolRegistry.getDefinitions(agent.config.tools)
      : []

    const request: WorkerExecuteRequest = {
      // ... 现有字段
      context: {
        userId: context.userId,
        conversationId: context.conversationId,
        memories: context.memories,
        toolDefinitions: toolDefs      // 新增
      }
    }
    // ...
  }

  // executeOnWorker 中 onMessage 扩展
  private executeOnWorker(...) {
    const onMessage = (response) => {
      // ... 现有 result/error 处理

      if (response.type === 'tool_request') {
        this.handleToolRequest(pooled.worker, response)
      }
      if (response.type === 'progress') {
        this.progressHandler?.(response.data)
      }
    }
  }

  private async handleToolRequest(worker: Worker, req: WorkerToolRequest): Promise<void> {
    const executor = this.toolRegistry?.get(req.toolName)
    const result = executor
      ? await executor.execute(req.toolArgs, { workingDir: this.defaultWorkingDir ?? process.cwd(), timeout: 30_000 })
      : { success: false, output: `未知工具: ${req.toolName}` }

    worker.postMessage({
      type: 'tool_response',
      taskId: req.taskId,
      callId: req.callId,
      result
    })
  }
}
```

### 4.4 时序图

```
Worker 线程                      主进程
    │                              │
    │ chat({ messages, tools })    │
    │──→ LLM API                   │
    │←── { toolCalls }             │
    │                              │
    │ postMessage(tool_request)    │
    │─────────────────────────────→│
    │                              │ toolRegistry.get(name).execute()
    │                              │ → spawn() / readFile() / fetch()
    │ postMessage(tool_response)   │
    │←─────────────────────────────│
    │                              │
    │ chat({ messages + results }) │
    │──→ LLM API                   │
    │←── { content, stop }         │
    │                              │
    │ postMessage(result)          │
    │─────────────────────────────→│ resolve Promise
```

---

## 5. LLM Client 改造

### 5.1 消息格式转换（抽到 RotatingClient）

文件: `src/main/llm/RotatingClient.ts`

新增 `protected buildRequestBody(request)` 方法，统一处理 tools 和 tool 消息的序列化：

```typescript
protected buildRequestBody(request: LLMRequest): Record<string, unknown> {
  const body: Record<string, unknown> = {
    model: request.model ?? this.defaultModel,
    messages: request.messages.map(m => {
      if (m.role === 'tool') {
        return { role: 'tool', tool_call_id: m.toolCallId, content: m.content }
      }
      if (m.role === 'assistant' && m.toolCalls) {
        return {
          role: 'assistant', content: m.content,
          tool_calls: m.toolCalls.map(tc => ({
            id: tc.id, type: 'function',
            function: { name: tc.function.name, arguments: tc.function.arguments }
          }))
        }
      }
      return { role: m.role, content: m.content }
    }),
    temperature: request.temperature ?? 0.7,
    max_tokens: request.maxTokens ?? 4096,
    stream: false
  }
  if (request.tools?.length) {
    body.tools = request.tools
    body.tool_choice = request.toolChoice ?? 'auto'
  }
  return body
}

protected parseResponse(data: any): LLMResponse {
  const choice = data.choices[0]
  return {
    content: choice.message.content ?? '',   // 兜底为空字符串，保持 string 类型
    model: data.model,
    usage: {
      promptTokens: data.usage?.prompt_tokens ?? 0,
      completionTokens: data.usage?.completion_tokens ?? 0
    },
    finishReason: choice.finish_reason,
    toolCalls: choice.message.tool_calls?.map(tc => ({
      id: tc.id, type: 'function' as const,
      function: { name: tc.function.name, arguments: tc.function.arguments }
    }))
  }
}
```

### 5.2 ClaudeClient / CodePlanClient 简化

子类 `chat()` 简化为：

```typescript
async chat(request: LLMRequest): Promise<LLMResponse> {
  return this.withRetry(async () => {
    const res = await fetch(`${this.baseUrl}/v1/chat/completions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${this.getKey()}` },
      body: JSON.stringify(this.buildRequestBody(request)),
      signal: request.abortSignal
    })
    if (!res.ok) { /* 错误处理不变 */ }
    return this.parseResponse(await res.json())
  })
}
```

### 5.3 进度事件推送链路

```
Agent 执行工具
  │ context.onProgress(event)
  ↓
AgentBus.emit({ type: 'task.progress', data: ToolProgressEvent })
  ↓
CoordinatorAgent 监听 → BrowserWindow.send(EVENT_TOOL_PROGRESS, event)
  ↓
渲染进程 useToolProgress() hook 消费

Worker 模式:
  Worker postMessage({ type: 'progress' })
  ↓
  WorkerPool.progressHandler → BrowserWindow.send(EVENT_TOOL_PROGRESS, event)
```

IPC 通道: `src/shared/ipcChannels.ts` 新增 `EVENT_TOOL_PROGRESS = 'event:tool:progress'`

> **命名一致性**: 使用冒号分隔（`event:tool:progress`），与现有 `event:task:progress` 保持风格统一。
> 两个事件的区别：`EVENT_TASK_PROGRESS` 是任务级进度（开始/结束），`EVENT_TOOL_PROGRESS` 是工具调用级进度（每轮 Tool Use 的详细步骤）。

### 5.4 渲染进程 Hook

文件: `src/renderer/hooks/useToolProgress.ts`（新增）

```typescript
export function useToolProgress(taskId?: string) {
  const [events, setEvents] = useState<ToolProgressEvent[]>([])

  useEffect(() => {
    const handler = (_e: any, event: ToolProgressEvent) => {
      if (!taskId || event.taskId === taskId) {
        setEvents(prev => [...prev, event])
      }
    }
    window.electron.ipcRenderer.on('event:tool:progress', handler)
    return () => { window.electron.ipcRenderer.removeListener('event:tool:progress', handler) }
  }, [taskId])

  return events
}
```

---

## 6. 启动注入

文件: `src/main/bootstrap.ts`

```typescript
// 在 LLM clients 之后、WorkerPool 之前新增:
import { ToolRegistry } from './tool/ToolRegistry'
import { RunCommandTool } from './tool/builtin/RunCommandTool'
import { FileOperationTool } from './tool/builtin/FileOperationTool'
import { HttpRequestTool } from './tool/builtin/HttpRequestTool'

const toolRegistry = new ToolRegistry()
toolRegistry.register(new RunCommandTool())
toolRegistry.register(new FileOperationTool())
toolRegistry.register(new HttpRequestTool())
log.info({ tools: toolRegistry.list() }, 'Tool registry initialized')

// WorkerPool 构造函数新增 toolRegistry 参数
const workerPool = new WorkerPool(
  config.workerPoolSize ?? 3, llmConfig, undefined, toolRegistry
)

// CoordinatorAgent 注入 toolRegistry
const coordinatorFactory = (userId: string) => {
  const coordinator = new CoordinatorAgent(userId, routerClient, executorClient)
  coordinator.setWorkerPool(workerPool)
  coordinator.setToolRegistry(toolRegistry)
  // ... agents 注册不变
}
```

CoordinatorAgent 新增方法:

```typescript
private toolRegistry?: ToolRegistry

setToolRegistry(registry: ToolRegistry): void {
  this.toolRegistry = registry
}

// 在 executeSingleAgent 和 executeSingleTask 两处构造 context 时都注入:
const executeCtx: AgentContext = {
  ...context,
  llmClient: this.executorClient,
  abortSignal: abortController.signal,
  toolRegistry: this.toolRegistry,
  onProgress: (event) => {
    this.bus.emit({
      type: 'task.progress',
      agentName: event.agentName ?? 'coordinator',
      taskId,
      data: event,
      timestamp: Date.now()
    })
  }
}

// 注意: executeSingleAgent (line 100-121) 和 executeSingleTask (line 188-208)
// 两处都必须注入 toolRegistry 和 onProgress，否则单 Agent 路径（占大多数请求）无法使用工具。
```

---

## 文件变更清单

### 修改文件 (15 个)

| 文件 | 改动 |
|------|------|
| `src/main/llm/types.ts` | 新增 ToolDefinition, ToolCall; LLMMessage 加 tool 角色; LLMRequest 加 tools; LLMResponse 加 toolCalls |
| `src/main/llm/RotatingClient.ts` | 新增 buildRequestBody() 和 parseResponse() 方法 |
| `src/main/llm/ClaudeClient.ts` | chat() 使用 buildRequestBody/parseResponse 简化 |
| `src/main/llm/CodePlanClient.ts` | 同上 |
| `src/main/agent/types.ts` | AgentConfig 加 tools/maxToolRounds; AgentContext 加 toolRegistry/toolExecutor/onProgress; 新增 ToolProgressEvent |
| `src/main/agent/SubAgent.ts` | run() 从 abstract 改为默认 Tool Use 循环; 新增 executeTool/resolveTools 方法 |
| `src/main/agent/CoordinatorAgent.ts` | 新增 setToolRegistry(); context 注入 toolRegistry 和 onProgress |
| `src/main/agent/builtin/CodingAgent.ts` | 新增 tools 配置; 删除 run() override |
| `src/main/agent/builtin/FileAgent.ts` | 同上 |
| `src/main/agent/builtin/ResearchAgent.ts` | 同上 |
| `src/main/worker/WorkerProtocol.ts` | 新增 WorkerToolRequest/WorkerToolResponse/WorkerProgressMessage 类型 |
| `src/main/worker/WorkerPool.ts` | 构造函数加 toolRegistry; handleToolRequest(); progressHandler |
| `src/main/worker/AgentWorkerEntry.ts` | Tool Use 循环; toolExecutor 委托; Anthropic SDK 适配 |
| `src/main/bootstrap.ts` | ToolRegistry 初始化和注入 |
| `src/shared/ipcChannels.ts` | 新增 EVENT_TOOL_PROGRESS |

### 新增文件 (6 个)

| 文件 | 内容 |
|------|------|
| `src/main/tool/types.ts` | ToolExecutor, ToolContext, ToolResult 接口 |
| `src/main/tool/ToolRegistry.ts` | 工具注册表 |
| `src/main/tool/builtin/RunCommandTool.ts` | shell 命令执行工具 |
| `src/main/tool/builtin/FileOperationTool.ts` | 文件操作工具 |
| `src/main/tool/builtin/HttpRequestTool.ts` | HTTP 请求工具 |
| `src/renderer/hooks/useToolProgress.ts` | 前端进度消费 hook |

### 不变文件

- `src/main/llm/ClientFactory.ts` — 工厂逻辑不变
- `src/main/llm/CostTracker.ts` — Token 统计不变
- `src/main/agent/AgentBus.ts` — 事件总线已支持 task.progress
- `src/main/agent/AgentRegistry.ts` — 注册表不变
- `src/main/agent/IntentClassifier.ts` — 意图分类不变
- `src/main/agent/TaskDispatcher.ts` — 任务分发不变
- `src/main/agent/TaskCollector.ts` — 结果汇总不变
- `src/main/agent/builtin/SummaryAgent.ts` — 无 tools，完全不变
- `src/main/memory/*` — 记忆系统不变
- `src/main/channel/*` — 渠道系统不变
- `src/main/database/*` — 数据库不变
