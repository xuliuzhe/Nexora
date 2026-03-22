# Phase 3: Agent MVP（单 Agent 直连 + IntentClassifier）

## Chunk 3: Agent 核心 — MVP 先跑通单 Agent

> **产品经理建议：** MVP 阶段先做单 Agent 全链路，多 Agent 拆分推到 Phase 6 迭代
> **架构师建议：** IntentClassifier 快速通道，简单问答不走任务拆分

---

### Task 3.1: Agent 类型与基类

**Files:**
- Create: `src/main/agent/types.ts`
- Create: `src/main/agent/SubAgent.ts`
- Create: `src/main/agent/AgentBus.ts`
- Create: `src/main/agent/ConcurrencyLimiter.ts`
- Test: `tests/unit/agent/`

- [ ] **Step 1: 定义 Agent 类型**

```typescript
// src/main/agent/types.ts
import type { LLMClient, TokenUsage } from '../llm/types'

export interface AgentTask {
  id: string
  type: string
  description: string
  input: Record<string, unknown>
  priority: number
  parentTaskId?: string
  dependsOn?: string[]
  abortController?: AbortController  // 取消机制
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
  usage?: TokenUsage  // 成本追踪
  durationMs: number
}

export interface AgentConfig {
  name: string
  description: string
  systemPrompt: string
  capabilities: string[]
  llmModel?: string
  execution: 'main' | 'worker'  // 轻活主线程，重活 Worker Thread
}

export interface AgentContext {
  userId: string
  conversationId: string
  llmClient: LLMClient
  memories: string[]
  abortSignal?: AbortSignal
}

export type AgentEventType =
  | 'task.started'
  | 'task.progress'
  | 'task.completed'
  | 'task.failed'
  | 'task.cancelled'
  | 'collaboration.request'
  | 'collaboration.response'

export interface AgentEvent {
  type: AgentEventType
  agentName: string
  taskId: string
  data: unknown
  timestamp: number
}
```

- [ ] **Step 2: 实现 AgentBus（含 listener 自动清理 — 架构师建议）**

```typescript
// src/main/agent/AgentBus.ts
import type { AgentEvent, AgentEventType } from './types'
import { EventEmitter } from 'events'
import { createChildLogger } from '../logger'

const log = createChildLogger('agent-bus')

export class AgentBus {
  private emitter = new EventEmitter()
  private listenerMap = new Map<string, Set<(...args: any[]) => void>>()

  emit(event: AgentEvent): void {
    this.emitter.emit(event.type, event)
    this.emitter.emit(`agent:${event.agentName}`, event)
    this.emitter.emit(`task:${event.taskId}`, event)
  }

  on(type: AgentEventType | string, handler: (event: AgentEvent) => void): void {
    this.emitter.on(type, handler)
    // 追踪 listeners 以便清理
    if (!this.listenerMap.has(type)) this.listenerMap.set(type, new Set())
    this.listenerMap.get(type)!.add(handler)
  }

  off(type: string, handler: (event: AgentEvent) => void): void {
    this.emitter.off(type, handler)
    this.listenerMap.get(type)?.delete(handler)
  }

  /** 等待特定任务完成（含超时） */
  waitForTask(taskId: string, timeoutMs = 60_000): Promise<AgentEvent> {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.off(`task:${taskId}`, handler)
        reject(new Error(`Task ${taskId} timed out after ${timeoutMs}ms`))
      }, timeoutMs)

      const handler = (event: AgentEvent) => {
        if (event.type === 'task.completed' || event.type === 'task.failed' || event.type === 'task.cancelled') {
          clearTimeout(timer)
          this.off(`task:${taskId}`, handler)
          resolve(event)
        }
      }
      this.on(`task:${taskId}`, handler)
    })
  }

  /** 清理指定任务的所有 listeners（架构师建议：防止内存泄漏） */
  cleanupTask(taskId: string): void {
    const key = `task:${taskId}`
    const listeners = this.listenerMap.get(key)
    if (listeners) {
      for (const fn of listeners) this.emitter.off(key, fn)
      this.listenerMap.delete(key)
    }
  }

  /** 清理所有 listeners */
  dispose(): void {
    this.emitter.removeAllListeners()
    this.listenerMap.clear()
    log.info('AgentBus disposed')
  }

  getListenerCount(): number {
    return this.emitter.listenerCount('task.completed')
      + this.emitter.listenerCount('task.failed')
  }
}
```

- [ ] **Step 3: 实现 ConcurrencyLimiter（替代 Worker Pool — 架构师建议）**

```typescript
// src/main/agent/ConcurrencyLimiter.ts
import { createChildLogger } from '../logger'

const log = createChildLogger('concurrency')

export class ConcurrencyLimiter {
  private running = 0
  private queue: Array<{ fn: () => Promise<any>; resolve: (v: any) => void; reject: (e: any) => void }> = []

  constructor(private maxConcurrency: number = 5) {}

  async run<T>(fn: () => Promise<T>): Promise<T> {
    if (this.running < this.maxConcurrency) {
      return this.execute(fn)
    }
    // 排队等待
    return new Promise((resolve, reject) => {
      this.queue.push({ fn, resolve, reject })
      log.debug({ queueSize: this.queue.length, running: this.running }, 'Task queued')
    })
  }

  private async execute<T>(fn: () => Promise<T>): Promise<T> {
    this.running++
    try {
      return await fn()
    } finally {
      this.running--
      this.processQueue()
    }
  }

  private processQueue(): void {
    if (this.queue.length === 0 || this.running >= this.maxConcurrency) return
    const next = this.queue.shift()!
    this.execute(next.fn).then(next.resolve, next.reject)
  }

  getStatus(): { running: number; queued: number } {
    return { running: this.running, queued: this.queue.length }
  }
}
```

- [ ] **Step 4: 实现 SubAgent 基类**

```typescript
// src/main/agent/SubAgent.ts
import type { AgentConfig, AgentContext, AgentTask, AgentTaskResult } from './types'
import type { AgentBus } from './AgentBus'
import type { LLMMessage } from '../llm/types'

export abstract class SubAgent {
  readonly config: AgentConfig
  protected bus: AgentBus

  constructor(config: AgentConfig, bus: AgentBus) {
    this.config = config
    this.bus = bus
  }

  async execute(task: AgentTask, context: AgentContext): Promise<AgentTaskResult> {
    const startTime = Date.now()
    this.bus.emit({
      type: 'task.started', agentName: this.config.name,
      taskId: task.id, data: { description: task.description }, timestamp: startTime
    })

    try {
      // 检查是否已取消
      if (context.abortSignal?.aborted) {
        return this.cancelledResult(task, startTime)
      }

      const result = await this.run(task, context)
      this.bus.emit({
        type: 'task.completed', agentName: this.config.name,
        taskId: task.id, data: result, timestamp: Date.now()
      })
      return { ...result, durationMs: Date.now() - startTime }
    } catch (err: any) {
      // AbortError = 用户取消
      if (err.name === 'AbortError') {
        return this.cancelledResult(task, startTime)
      }

      const failResult: AgentTaskResult = {
        taskId: task.id, agentName: this.config.name,
        status: 'failed', output: String(err), summary: `任务失败: ${err}`,
        durationMs: Date.now() - startTime
      }
      this.bus.emit({
        type: 'task.failed', agentName: this.config.name,
        taskId: task.id, data: failResult, timestamp: Date.now()
      })
      return failResult
    } finally {
      // 清理 listener（架构师建议：防泄漏）
      this.bus.cleanupTask(task.id)
    }
  }

  protected abstract run(task: AgentTask, context: AgentContext): Promise<AgentTaskResult>

  protected buildMessages(task: AgentTask, context: AgentContext): LLMMessage[] {
    const messages: LLMMessage[] = [
      { role: 'system', content: this.config.systemPrompt }
    ]
    if (context.memories.length > 0) {
      messages.push({
        role: 'system',
        content: `相关历史记忆:\n${context.memories.join('\n---\n')}`
      })
    }
    messages.push({ role: 'user', content: task.description })
    return messages
  }

  private cancelledResult(task: AgentTask, startTime: number): AgentTaskResult {
    const result: AgentTaskResult = {
      taskId: task.id, agentName: this.config.name,
      status: 'cancelled', output: '任务已取消', summary: '用户取消了任务',
      durationMs: Date.now() - startTime
    }
    this.bus.emit({
      type: 'task.cancelled', agentName: this.config.name,
      taskId: task.id, data: result, timestamp: Date.now()
    })
    return result
  }
}
```

- [ ] **Step 5: 写 AgentBus 测试（含内存泄漏验证）**

```typescript
// tests/unit/agent/agent-bus.test.ts
import { describe, it, expect, vi } from 'vitest'
import { AgentBus } from '../../../src/main/agent/AgentBus'

describe('AgentBus', () => {
  it('should emit and receive events', () => {
    const bus = new AgentBus()
    const handler = vi.fn()
    bus.on('task.completed', handler)
    bus.emit({
      type: 'task.completed', agentName: 'coder',
      taskId: 't1', data: { output: 'done' }, timestamp: Date.now()
    })
    expect(handler).toHaveBeenCalledOnce()
    bus.dispose()
  })

  it('should wait for task completion', async () => {
    const bus = new AgentBus()
    setTimeout(() => {
      bus.emit({
        type: 'task.completed', agentName: 'coder',
        taskId: 't1', data: {}, timestamp: Date.now()
      })
    }, 50)
    const event = await bus.waitForTask('t1', 1000)
    expect(event.type).toBe('task.completed')
    bus.dispose()
  })

  it('should timeout on waitForTask', async () => {
    const bus = new AgentBus()
    await expect(bus.waitForTask('t-never', 100)).rejects.toThrow('timed out')
    bus.dispose()
  })

  it('should cleanup task listeners (prevent memory leak)', () => {
    const bus = new AgentBus()
    const handler = vi.fn()
    bus.on('task:t1', handler)
    bus.cleanupTask('t1')
    bus.emit({ type: 'task.completed', agentName: 'a', taskId: 't1', data: {}, timestamp: 0 })
    // handler should NOT be called after cleanup
    expect(handler).not.toHaveBeenCalled()
    bus.dispose()
  })
})
```

- [ ] **Step 6: 写 ConcurrencyLimiter 测试**

```typescript
// tests/unit/agent/concurrency-limiter.test.ts
import { describe, it, expect } from 'vitest'
import { ConcurrencyLimiter } from '../../../src/main/agent/ConcurrencyLimiter'

describe('ConcurrencyLimiter', () => {
  it('should limit concurrent execution', async () => {
    const limiter = new ConcurrencyLimiter(2)
    let maxConcurrent = 0
    let current = 0

    const task = () => limiter.run(async () => {
      current++
      maxConcurrent = Math.max(maxConcurrent, current)
      await new Promise(r => setTimeout(r, 50))
      current--
    })

    await Promise.all([task(), task(), task(), task()])
    expect(maxConcurrent).toBeLessThanOrEqual(2)
  })
})
```

- [ ] **Step 7: 运行测试**

```bash
npx vitest run tests/unit/agent/
```
Expected: ALL PASS

- [ ] **Step 8: Commit**

```bash
git add -A
git commit -m "feat: agent system - types, SubAgent, AgentBus (leak-safe), ConcurrencyLimiter"
```

---

### Task 3.2: IntentClassifier + CoordinatorAgent（MVP 版）

> **架构师建议：** 快速通道 — 简单问答直接回复，不走任务拆分
> **产品经理建议：** MVP 先做单 Agent 直连

**Files:**
- Create: `src/main/agent/IntentClassifier.ts`
- Create: `src/main/agent/CoordinatorAgent.ts`
- Create: `src/main/agent/AgentRegistry.ts`
- Create: `src/main/agent/builtin/CodingAgent.ts`
- Create: `src/main/agent/builtin/ResearchAgent.ts`
- Create: `src/main/agent/builtin/FileAgent.ts`
- Create: `src/main/agent/builtin/SummaryAgent.ts`
- Create: `src/main/agent/templates/builtinTemplates.ts`
- Test: `tests/unit/agent/coordinator.test.ts`

- [ ] **Step 1: 实现 IntentClassifier（快速通道）**

```typescript
// src/main/agent/IntentClassifier.ts
import type { LLMClient } from '../llm/types'
import { createChildLogger } from '../logger'

const log = createChildLogger('intent')

export type IntentType = 'quick_answer' | 'single_agent' | 'multi_agent'

export interface IntentResult {
  type: IntentType
  agentName?: string       // single_agent 时指定哪个 Agent
  confidence: number       // 0-1
  reasoning: string
}

const INTENT_PROMPT = `你是一个意图分类器。分析用户消息，判断需要哪种处理方式。

输出 JSON:
{
  "type": "quick_answer" | "single_agent" | "multi_agent",
  "agentName": "agent名称(仅 single_agent 时)",
  "confidence": 0.0-1.0,
  "reasoning": "判断理由"
}

规则:
- quick_answer: 简单闲聊、问候、常识问答、不需要工具/文件操作
- single_agent: 明确属于某个 Agent 的任务（编码、文件操作、调研等）
- multi_agent: 复杂任务需要多个 Agent 协作

可用 Agent: {agents}`

export class IntentClassifier {
  constructor(
    private routerClient: LLMClient,  // 用便宜模型做分类
    private agentDescriptions: string
  ) {}

  async classify(message: string): Promise<IntentResult> {
    try {
      const response = await this.routerClient.chat({
        messages: [
          { role: 'system', content: INTENT_PROMPT.replace('{agents}', this.agentDescriptions) },
          { role: 'user', content: message }
        ],
        temperature: 0.1,
        maxTokens: 256
      })

      const match = response.content.match(/\{[\s\S]*\}/)
      if (match) {
        const parsed = JSON.parse(match[0])
        log.debug({ intent: parsed.type, agent: parsed.agentName }, 'Intent classified')
        return parsed
      }
    } catch (err) {
      log.warn({ err }, 'Intent classification failed, defaulting to single_agent')
    }

    // 分类失败时默认走单 Agent
    return { type: 'single_agent', confidence: 0.5, reasoning: 'classification failed' }
  }
}
```

- [ ] **Step 2: 实现 AgentRegistry（含模板系统 — 产品经理建议）**

```typescript
// src/main/agent/AgentRegistry.ts
import type { AgentConfig } from './types'
import { SubAgent } from './SubAgent'

export interface AgentTemplate {
  name: string
  description: string
  systemPrompt: string
  capabilities: string[]
  llmModel?: string
}

export class AgentRegistry {
  private agents = new Map<string, SubAgent>()
  private templates = new Map<string, AgentTemplate>()

  register(agent: SubAgent): void {
    this.agents.set(agent.config.name, agent)
  }

  get(name: string): SubAgent | undefined {
    return this.agents.get(name)
  }

  getByCapability(capability: string): SubAgent[] {
    return [...this.agents.values()].filter(
      a => a.config.capabilities.includes(capability)
    )
  }

  /** 获取第一个可用 Agent（MVP: 默认 Agent） */
  getDefault(): SubAgent | undefined {
    return this.agents.values().next().value
  }

  list(): AgentConfig[] {
    return [...this.agents.values()].map(a => a.config)
  }

  listDescriptions(): string {
    return this.list().map(a =>
      `- ${a.name}: ${a.description} (能力: ${a.capabilities.join(', ')})`
    ).join('\n')
  }

  remove(name: string): void {
    this.agents.delete(name)
  }

  // --- 模板系统 ---
  registerTemplate(template: AgentTemplate): void {
    this.templates.set(template.name, template)
  }

  getTemplate(name: string): AgentTemplate | undefined {
    return this.templates.get(name)
  }

  listTemplates(): AgentTemplate[] {
    return [...this.templates.values()]
  }
}
```

- [ ] **Step 3: 实现 CoordinatorAgent（MVP 版 — 单 Agent 直连）**

> MVP 阶段：IntentClassifier → quick_answer 直接回 / single_agent 分派给一个 Agent
> multi_agent 路径暂时 fallback 到 single_agent，Phase 6 再实现完整拆分

```typescript
// src/main/agent/CoordinatorAgent.ts
import type { AgentContext, AgentTask, AgentTaskResult } from './types'
import { AgentBus } from './AgentBus'
import { AgentRegistry } from './AgentRegistry'
import { IntentClassifier, type IntentResult } from './IntentClassifier'
import { ConcurrencyLimiter } from './ConcurrencyLimiter'
import type { LLMClient } from '../llm/types'
import { randomUUID } from 'crypto'
import { createChildLogger } from '../logger'

const log = createChildLogger('coordinator')

export class CoordinatorAgent {
  readonly userId: string
  readonly bus: AgentBus
  readonly registry: AgentRegistry
  private classifier: IntentClassifier
  private limiter: ConcurrencyLimiter
  private workerPool: any | null = null  // Phase 6 注入 WorkerPool
  private executorClient: LLMClient  // 强模型执行
  private activeTasks = new Map<string, AbortController>()

  constructor(
    userId: string,
    routerClient: LLMClient,   // 便宜模型做分类
    executorClient: LLMClient  // 强模型做执行
  ) {
    this.userId = userId
    this.bus = new AgentBus()
    this.registry = new AgentRegistry()
    this.executorClient = executorClient
    this.limiter = new ConcurrencyLimiter(3)  // 每用户最多 3 个并发任务
    this.classifier = new IntentClassifier(routerClient, '')
  }

  /** 更新分类器的 Agent 描述 */
  refreshClassifier(): void {
    this.classifier = new IntentClassifier(
      (this.classifier as any).routerClient,
      this.registry.listDescriptions()
    )
  }

  async handleMessage(message: string, context: AgentContext): Promise<string> {
    log.info({ userId: this.userId, msgLen: message.length }, 'Handling message')

    // 1. 意图分类（快速通道）
    const intent = await this.classifier.classify(message)
    log.debug({ intent: intent.type, agent: intent.agentName }, 'Intent classified')

    // 2. 快速回答 — 不走 Agent，直接 LLM 回复
    if (intent.type === 'quick_answer') {
      return this.quickAnswer(message, context)
    }

    // 3. 单 Agent 执行（MVP 主路径）
    return this.executeSingleAgent(message, intent, context)
  }

  /** 快速通道：简单问答直接回复 */
  private async quickAnswer(message: string, context: AgentContext): Promise<string> {
    const response = await this.executorClient.chat({
      messages: [
        { role: 'system', content: '你是一个友好的 AI 助手。用简洁的中文回复。' },
        ...context.memories.map(m => ({ role: 'system' as const, content: `记忆: ${m}` })),
        { role: 'user', content: message }
      ],
      abortSignal: context.abortSignal
    })
    return response.content
  }

  /** 单 Agent 执行 */
  private async executeSingleAgent(
    message: string, intent: IntentResult, context: AgentContext
  ): Promise<string> {
    // 选择 Agent
    const agent = intent.agentName
      ? this.registry.get(intent.agentName)
      : this.registry.getDefault()

    if (!agent) {
      log.warn({ intent }, 'No agent found, falling back to quick answer')
      return this.quickAnswer(message, context)
    }

    const taskId = randomUUID()
    const abortController = new AbortController()
    this.activeTasks.set(taskId, abortController)

    try {
      const task: AgentTask = {
        id: taskId,
        type: agent.config.name,
        description: message,
        input: {},
        priority: 5,
        abortController
      }

      const result = await this.limiter.run(() =>
        agent.execute(task, {
          ...context,
          llmClient: this.executorClient,
          abortSignal: abortController.signal
        })
      )

      return result.output
    } finally {
      this.activeTasks.delete(taskId)
    }
  }

  /** 取消正在执行的任务（架构师建议） */
  cancelTask(taskId: string): boolean {
    const controller = this.activeTasks.get(taskId)
    if (controller) {
      controller.abort()
      this.activeTasks.delete(taskId)
      log.info({ taskId }, 'Task cancelled')
      return true
    }
    return false
  }

  /** 取消所有活跃任务 */
  cancelAll(): void {
    for (const [taskId, controller] of this.activeTasks) {
      controller.abort()
      log.info({ taskId }, 'Task cancelled (cancelAll)')
    }
    this.activeTasks.clear()
  }

  dispose(): void {
    this.cancelAll()
    this.bus.dispose()
  }
}
```

- [ ] **Step 4: 实现内置 CodingAgent（支持 OpenClaw 后端 — 调研建议）**

```typescript
// src/main/agent/builtin/CodingAgent.ts
import { SubAgent } from '../SubAgent'
import type { AgentTask, AgentTaskResult, AgentContext } from '../types'
import type { AgentBus } from '../AgentBus'

export class CodingAgent extends SubAgent {
  constructor(bus: AgentBus, private useOpenClaw = false) {
    super({
      name: 'coding',
      description: '编写、修改、审查代码',
      systemPrompt: `你是一个专业的编码助手。你的职责是:
- 编写高质量的代码
- 修改和重构现有代码
- 代码审查和问题分析
完成后请提供简洁的总结。`,
      capabilities: ['coding', 'review', 'refactor'],
      execution: 'worker'  // 可能调 OpenClaw / 执行代码，走 Worker
    }, bus)
  }

  protected async run(task: AgentTask, context: AgentContext): Promise<AgentTaskResult> {
    // TODO Phase 后期: 如果 useOpenClaw 为 true，走 OpenClaw CLI 适配
    // 目前直接走 LLM
    const messages = this.buildMessages(task, context)
    const response = await context.llmClient.chat({
      messages,
      temperature: 0.3,
      abortSignal: context.abortSignal
    })

    return {
      taskId: task.id,
      agentName: this.config.name,
      status: 'completed',
      output: response.content,
      summary: `编码任务完成: ${task.description.slice(0, 50)}...`,
      usage: response.usage,
      durationMs: 0
    }
  }
}
```

- [ ] **Step 5: 实现 ResearchAgent、FileAgent、SummaryAgent**

结构与 CodingAgent 一致，修改 systemPrompt、capabilities 和 execution 模式：

```typescript
// src/main/agent/builtin/ResearchAgent.ts
export class ResearchAgent extends SubAgent {
  constructor(bus: AgentBus) {
    super({
      name: 'research',
      description: '搜索资料、调研最佳实践、技术选型分析',
      systemPrompt: `你是一个专业的调研助手...`,
      capabilities: ['research', 'analysis', 'comparison'],
      execution: 'main'  // 纯 LLM 对话，走主线程
    }, bus)
  }
  // run() 同 CodingAgent 模式
}
```

```typescript
// src/main/agent/builtin/FileAgent.ts
export class FileAgent extends SubAgent {
  constructor(bus: AgentBus) {
    super({
      name: 'file',
      description: '文件读写、目录操作、大文件处理',
      systemPrompt: `你是一个文件操作助手...`,
      capabilities: ['file-read', 'file-write', 'file-search'],
      execution: 'worker'  // 文件 I/O 可能阻塞，走 Worker
    }, bus)
  }
}
```

```typescript
// src/main/agent/builtin/SummaryAgent.ts
export class SummaryAgent extends SubAgent {
  constructor(bus: AgentBus) {
    super({
      name: 'summary',
      description: '总结长文本、会议纪要、文档摘要',
      systemPrompt: `你是一个总结助手...`,
      capabilities: ['summarize', 'extract', 'compress'],
      execution: 'main'  // 纯 LLM 对话，走主线程
    }, bus)
  }
}
```

**execution 模式总结：**
| Agent | execution | 理由 |
|-------|-----------|------|
| CodingAgent | `worker` | 可能调 OpenClaw CLI / 执行代码 |
| FileAgent | `worker` | 文件 I/O 可能阻塞主线程 |
| ResearchAgent | `main` | 纯 LLM 对话，无阻塞操作 |
| SummaryAgent | `main` | 纯 LLM 对话，无阻塞操作 |

- [ ] **Step 6: 实现 Agent 模板（产品经理建议）**

```typescript
// src/main/agent/templates/builtinTemplates.ts
import type { AgentTemplate } from '../AgentRegistry'

export const BUILTIN_TEMPLATES: AgentTemplate[] = [
  {
    name: '数据分析师',
    description: '分析数据集、生成报表、提供统计洞察',
    systemPrompt: '你是一个数据分析专家...',
    capabilities: ['data-analysis', 'statistics', 'visualization']
  },
  {
    name: '文案写手',
    description: '撰写各类文案、邮件、报告',
    systemPrompt: '你是一个专业的文案写手...',
    capabilities: ['copywriting', 'email', 'report']
  },
  {
    name: '翻译助手',
    description: '中英文互译，支持专业术语',
    systemPrompt: '你是一个专业翻译...',
    capabilities: ['translation', 'localization']
  }
]
```

- [ ] **Step 7: 写 IntentClassifier 测试**

```typescript
// tests/unit/agent/intent-classifier.test.ts
import { describe, it, expect, vi } from 'vitest'
import { IntentClassifier } from '../../../src/main/agent/IntentClassifier'

describe('IntentClassifier', () => {
  const mockClient = {
    provider: 'test',
    chat: vi.fn(),
    chatStream: vi.fn()
  }

  it('should classify simple greeting as quick_answer', async () => {
    mockClient.chat.mockResolvedValue({
      content: '{"type":"quick_answer","confidence":0.95,"reasoning":"simple greeting"}',
      model: 'test', usage: { promptTokens: 0, completionTokens: 0 }, finishReason: 'stop'
    })

    const classifier = new IntentClassifier(mockClient, 'coding: 编码')
    const result = await classifier.classify('你好')
    expect(result.type).toBe('quick_answer')
  })

  it('should classify code request as single_agent', async () => {
    mockClient.chat.mockResolvedValue({
      content: '{"type":"single_agent","agentName":"coding","confidence":0.9,"reasoning":"code task"}',
      model: 'test', usage: { promptTokens: 0, completionTokens: 0 }, finishReason: 'stop'
    })

    const classifier = new IntentClassifier(mockClient, 'coding: 编码')
    const result = await classifier.classify('帮我写一个 Python 排序算法')
    expect(result.type).toBe('single_agent')
    expect(result.agentName).toBe('coding')
  })

  it('should fallback to single_agent on parse error', async () => {
    mockClient.chat.mockResolvedValue({
      content: 'invalid json',
      model: 'test', usage: { promptTokens: 0, completionTokens: 0 }, finishReason: 'stop'
    })

    const classifier = new IntentClassifier(mockClient, '')
    const result = await classifier.classify('test')
    expect(result.type).toBe('single_agent')
    expect(result.confidence).toBe(0.5)
  })
})
```

- [ ] **Step 8: 写 CoordinatorAgent 测试**

```typescript
// tests/unit/agent/coordinator.test.ts
// Mock LLMClient, 验证:
// - quick_answer 走快速通道
// - single_agent 分派给对应 Agent
// - cancelTask 能正确取消
// - cancelAll 清理所有任务
```

- [ ] **Step 9: 运行测试**

```bash
npx vitest run tests/unit/agent/
```
Expected: ALL PASS

- [ ] **Step 10: Commit**

```bash
git add -A
git commit -m "feat: agent MVP - IntentClassifier fast path, CoordinatorAgent, builtin agents, templates"
```
