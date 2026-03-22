# Phase 6: 多 Agent 协作 + Worker 线程池（迭代 1）

## Chunk 6: TaskDispatcher + 混合执行（主线程/Worker） + TaskCollector

> **产品经理建议：** 多 Agent 作为 MVP 后的第一个迭代
> **架构师建议：** 拓扑排序执行 + 并行无依赖任务 + 混合执行策略（轻活主线程，重活 Worker Thread）

---

### Task 6.1: TaskDispatcher（LLM 驱动任务拆分）

**Files:**
- Create: `src/main/agent/TaskDispatcher.ts`
- Create: `src/main/agent/TaskCollector.ts`
- Modify: `src/main/agent/CoordinatorAgent.ts` — 增加 multi_agent 路径
- Test: `tests/unit/agent/dispatcher.test.ts`

- [ ] **Step 1: 实现 TaskDispatcher**

```typescript
// src/main/agent/TaskDispatcher.ts
import type { AgentTask, AgentContext } from './types'
import type { LLMClient } from '../llm/types'
import type { AgentRegistry } from './AgentRegistry'
import { randomUUID } from 'crypto'
import { createChildLogger } from '../logger'

const log = createChildLogger('dispatcher')

const DISPATCH_PROMPT = `你是一个任务调度器。分析用户需求，拆分为子任务并分配给合适的 Agent。

可用 Agent:
{agents}

输出严格 JSON:
{
  "analysis": "对需求的理解",
  "tasks": [
    {
      "type": "agent名称",
      "description": "具体任务描述",
      "priority": 1-10,
      "dependsOn": []
    }
  ]
}

规则:
- 尽量将任务拆细，每个 Agent 专注一件事
- 标注依赖关系（dependsOn 填数组索引号 0-based）
- 简单任务只需一个 Agent
- priority 越大优先级越高`

export class TaskDispatcher {
  constructor(
    private registry: AgentRegistry,
    private routerClient: LLMClient  // 用便宜模型做拆分
  ) {}

  async dispatch(userMessage: string, context: AgentContext): Promise<AgentTask[]> {
    const agents = this.registry.list()
    const prompt = DISPATCH_PROMPT.replace('{agents}',
      agents.map(a => `- ${a.name}: ${a.description} (能力: ${a.capabilities.join(', ')})`).join('\n')
    )

    const response = await this.routerClient.chat({
      messages: [
        { role: 'system', content: prompt },
        { role: 'user', content: userMessage }
      ],
      temperature: 0.3,
      maxTokens: 512
    })

    try {
      const parsed = JSON.parse(this.extractJson(response.content))
      const taskIds: string[] = []

      const tasks = parsed.tasks.map((t: any, index: number) => {
        const id = randomUUID()
        taskIds.push(id)
        return {
          id,
          type: t.type,
          description: t.description,
          input: {},
          priority: t.priority ?? 5,
          dependsOn: (t.dependsOn ?? []).map((i: number) => taskIds[i]).filter(Boolean)
        } satisfies AgentTask
      })

      log.info({ taskCount: tasks.length, analysis: parsed.analysis }, 'Tasks dispatched')
      return tasks
    } catch (err) {
      log.warn({ err }, 'Task dispatch parse failed, creating single task')
      return [{
        id: randomUUID(),
        type: this.registry.getDefault()?.config.name ?? 'coding',
        description: userMessage,
        input: {},
        priority: 5
      }]
    }
  }

  private extractJson(text: string): string {
    const match = text.match(/\{[\s\S]*\}/)
    return match ? match[0] : '{}'
  }
}
```

- [ ] **Step 2: 实现 TaskCollector**

```typescript
// src/main/agent/TaskCollector.ts
import type { AgentTaskResult, AgentContext } from './types'
import type { LLMClient } from '../llm/types'

const SUMMARY_PROMPT = `你是一个任务汇总助手。下面是多个 Agent 完成任务的结果。

规则:
- 用简洁中文汇总
- 如果有失败的任务，说明原因
- 突出关键结果
- 如果有代码/文件产出，列出来`

export class TaskCollector {
  constructor(private llmClient: LLMClient) {}

  async summarize(results: AgentTaskResult[], context: AgentContext): Promise<string> {
    // 单个成功结果直接返回
    if (results.length === 1 && results[0].status === 'completed') {
      return results[0].output
    }

    const resultsText = results.map(r =>
      `[${r.agentName}] 状态: ${r.status}\n总结: ${r.summary}\n输出: ${r.output.slice(0, 300)}`
    ).join('\n\n---\n\n')

    const response = await this.llmClient.chat({
      messages: [
        { role: 'system', content: SUMMARY_PROMPT },
        { role: 'user', content: resultsText }
      ],
      temperature: 0.5,
      maxTokens: 1024
    })

    return response.content
  }
}
```

- [ ] **Step 3: 升级 CoordinatorAgent 支持 multi_agent 路径**

在 `CoordinatorAgent.ts` 中增加：

```typescript
// 在 handleMessage 中补充 multi_agent 分支:

if (intent.type === 'multi_agent') {
  return this.executeMultiAgent(message, context)
}

private async executeMultiAgent(message: string, context: AgentContext): Promise<string> {
  // 1. LLM 拆分任务
  const tasks = await this.dispatcher.dispatch(message, context)

  // 2. 拓扑排序执行（并行无依赖的任务）
  const results = await this.executeTasksTopological(tasks, context)

  // 3. 汇总
  return this.collector.summarize(results, context)
}

private async executeTasksTopological(
  tasks: AgentTask[], context: AgentContext
): Promise<AgentTaskResult[]> {
  const results: AgentTaskResult[] = []
  const completed = new Set<string>()

  while (completed.size < tasks.length) {
    const ready = tasks.filter(t =>
      !completed.has(t.id) &&
      (t.dependsOn ?? []).every(dep => completed.has(dep))
    )

    if (ready.length === 0 && completed.size < tasks.length) {
      throw new Error('Circular dependency detected')
    }

    // 并行执行无依赖任务（ConcurrencyLimiter 控制并发）
    const batchResults = await Promise.all(
      ready.map(task => this.executeSingleTask(task, context))
    )

    for (const result of batchResults) {
      results.push(result)
      completed.add(result.taskId)

      // 处理协作请求
      if (result.status === 'needs_collaboration' && result.collaborationRequest) {
        const collabResult = await this.handleCollaboration(result, context)
        if (collabResult) results.push(collabResult)
      }
    }
  }

  return results
}

private async executeSingleTask(task: AgentTask, context: AgentContext): Promise<AgentTaskResult> {
  const agent = this.registry.get(task.type)
  if (!agent) {
    return {
      taskId: task.id, agentName: task.type,
      status: 'failed', output: `未找到 Agent: ${task.type}`,
      summary: `Agent ${task.type} 不存在`, durationMs: 0
    }
  }

  // 混合执行策略：根据 agent.config.execution 路由
  const executeCtx = {
    ...context,
    llmClient: this.executorClient,
    abortSignal: context.abortSignal
  }

  if (agent.config.execution === 'worker' && this.workerPool) {
    // 重活走 Worker Thread（代码执行、文件操作等）
    return this.workerPool.run(agent, task, executeCtx)
  }
  // 轻活走主线程 ConcurrencyLimiter（纯 LLM 对话）
  return this.limiter.run(() => agent.execute(task, executeCtx))
}

private async handleCollaboration(
  result: AgentTaskResult, context: AgentContext
): Promise<AgentTaskResult | null> {
  const req = result.collaborationRequest!
  const targetAgent = this.registry.get(req.targetAgent)
  if (!targetAgent) return null

  const collabTask: AgentTask = {
    id: `${result.taskId}-collab`,
    type: req.targetAgent,
    description: req.message,
    input: req.context,
    priority: 8,
    parentTaskId: result.taskId
  }
  return targetAgent.execute(collabTask, {
    ...context,
    llmClient: this.executorClient
  })
}
```

- [ ] **Step 4: 写 TaskDispatcher 测试**

```typescript
// tests/unit/agent/dispatcher.test.ts
import { describe, it, expect, vi } from 'vitest'
import { TaskDispatcher } from '../../../src/main/agent/TaskDispatcher'
import { AgentRegistry } from '../../../src/main/agent/AgentRegistry'

describe('TaskDispatcher', () => {
  it('should parse LLM response into tasks', async () => {
    const mockClient = {
      provider: 'test',
      chat: vi.fn().mockResolvedValue({
        content: JSON.stringify({
          analysis: 'need coding and research',
          tasks: [
            { type: 'research', description: 'search for best practices', priority: 8 },
            { type: 'coding', description: 'write the implementation', priority: 7, dependsOn: [0] }
          ]
        }),
        model: 'test', usage: { promptTokens: 0, completionTokens: 0 }, finishReason: 'stop'
      }),
      chatStream: vi.fn()
    }

    const registry = new AgentRegistry()
    // register mock agents...
    const dispatcher = new TaskDispatcher(registry, mockClient)
    const tasks = await dispatcher.dispatch('help me build X', {} as any)

    expect(tasks).toHaveLength(2)
    expect(tasks[0].type).toBe('research')
    expect(tasks[1].dependsOn).toContain(tasks[0].id)
  })

  it('should fallback to single task on parse error', async () => {
    const mockClient = {
      provider: 'test',
      chat: vi.fn().mockResolvedValue({
        content: 'not json', model: 'test',
        usage: { promptTokens: 0, completionTokens: 0 }, finishReason: 'stop'
      }),
      chatStream: vi.fn()
    }

    const registry = new AgentRegistry()
    const dispatcher = new TaskDispatcher(registry, mockClient)
    const tasks = await dispatcher.dispatch('test', {} as any)
    expect(tasks).toHaveLength(1)
  })
})
```

- [ ] **Step 5: 运行测试**

```bash
npx vitest run tests/unit/agent/
```

- [ ] **Step 6: Commit**

```bash
git add -A
git commit -m "feat: multi-agent collaboration - TaskDispatcher, TaskCollector, topological execution, hybrid routing"
```

---

### Task 6.2: Worker 线程池（混合执行策略 — 重活隔离）

> **架构师建议：** 重活（代码执行、大文件处理、CLI 调用）走 Worker Thread 隔离
> **用户需求：** Agent 可能也需要干重活

**Files:**
- Create: `src/main/worker/WorkerProtocol.ts`
- Create: `src/main/worker/WorkerPool.ts`
- Create: `src/main/worker/AgentWorkerEntry.ts`
- Create: `src/main/worker/index.ts`
- Modify: `src/main/agent/CoordinatorAgent.ts` — 注入 WorkerPool
- Test: `tests/unit/worker/worker-pool.test.ts`

- [ ] **Step 1: 定义 Worker 通信协议**

```typescript
// src/main/worker/WorkerProtocol.ts

/** 主线程 → Worker 的消息 */
export interface WorkerRequest {
  type: 'execute'
  taskId: string
  agentName: string
  agentConfig: {
    name: string
    description: string
    systemPrompt: string
    capabilities: string[]
    execution: 'main' | 'worker'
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
  }
  llmConfig: {
    provider: string
    apiKeys: string[]
    baseUrl: string
    model: string
  }
}

/** Worker → 主线程的消息 */
export interface WorkerResponse {
  type: 'result' | 'progress' | 'error'
  taskId: string
  data: any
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
```

- [ ] **Step 2: 实现 WorkerPool**

```typescript
// src/main/worker/WorkerPool.ts
import { Worker } from 'worker_threads'
import { resolve } from 'path'
import type { WorkerRequest, WorkerResponse, WorkerResult } from './WorkerProtocol'
import type { SubAgent } from '../agent/SubAgent'
import type { AgentTask, AgentTaskResult, AgentContext } from '../agent/types'
import { createChildLogger } from '../logger'

const log = createChildLogger('worker-pool')

interface PooledWorker {
  worker: Worker
  busy: boolean
}

export class WorkerPool {
  private workers: PooledWorker[] = []
  private queue: Array<{
    request: WorkerRequest
    resolve: (result: AgentTaskResult) => void
    reject: (err: Error) => void
  }> = []
  private llmConfig: { provider: string; apiKeys: string[]; baseUrl: string; model: string }

  constructor(
    private poolSize: number = 3,
    llmConfig: { provider: string; apiKeys: string[]; baseUrl: string; model: string }
  ) {
    this.llmConfig = llmConfig
    this.initWorkers()
  }

  private initWorkers(): void {
    const workerPath = resolve(__dirname, 'AgentWorkerEntry.js')
    for (let i = 0; i < this.poolSize; i++) {
      const worker = new Worker(workerPath)
      this.workers.push({ worker, busy: false })
      log.info({ workerId: i }, 'Worker thread created')
    }
  }

  /** 在 Worker 线程中执行 Agent 任务 */
  async run(agent: SubAgent, task: AgentTask, context: AgentContext): Promise<AgentTaskResult> {
    const request: WorkerRequest = {
      type: 'execute',
      taskId: task.id,
      agentName: agent.config.name,
      agentConfig: {
        name: agent.config.name,
        description: agent.config.description,
        systemPrompt: agent.config.systemPrompt,
        capabilities: agent.config.capabilities,
        execution: agent.config.execution
      },
      task: {
        id: task.id,
        type: task.type,
        description: task.description,
        input: task.input,
        priority: task.priority
      },
      context: {
        userId: context.userId,
        conversationId: context.conversationId,
        memories: context.memories
      },
      llmConfig: this.llmConfig
    }

    return new Promise((resolve, reject) => {
      const idle = this.workers.find(w => !w.busy)
      if (idle) {
        this.executeOnWorker(idle, request, resolve, reject)
      } else {
        this.queue.push({ request, resolve, reject })
        log.debug({ queueSize: this.queue.length }, 'Task queued for worker')
      }
    })
  }

  private executeOnWorker(
    pooled: PooledWorker,
    request: WorkerRequest,
    resolve: (result: AgentTaskResult) => void,
    reject: (err: Error) => void
  ): void {
    pooled.busy = true

    const onMessage = (response: WorkerResponse) => {
      if (response.taskId !== request.taskId) return

      if (response.type === 'result') {
        pooled.worker.off('message', onMessage)
        pooled.worker.off('error', onError)
        pooled.busy = false
        this.processQueue()

        const result = response.data as WorkerResult
        resolve({
          taskId: result.taskId,
          agentName: result.agentName,
          status: result.status,
          output: result.output,
          summary: result.summary,
          usage: result.usage,
          durationMs: result.durationMs
        })
      } else if (response.type === 'error') {
        pooled.worker.off('message', onMessage)
        pooled.worker.off('error', onError)
        pooled.busy = false
        this.processQueue()
        reject(new Error(response.data?.message ?? 'Worker error'))
      }
      // type === 'progress' → 可以通过 AgentBus 转发进度事件
    }

    const onError = (err: Error) => {
      pooled.worker.off('message', onMessage)
      pooled.busy = false
      this.processQueue()
      reject(err)
    }

    pooled.worker.on('message', onMessage)
    pooled.worker.once('error', onError)
    pooled.worker.postMessage(request)
  }

  private processQueue(): void {
    if (this.queue.length === 0) return
    const idle = this.workers.find(w => !w.busy)
    if (!idle) return
    const next = this.queue.shift()!
    this.executeOnWorker(idle, next.request, next.resolve, next.reject)
  }

  getStatus(): { total: number; busy: number; queued: number } {
    return {
      total: this.workers.length,
      busy: this.workers.filter(w => w.busy).length,
      queued: this.queue.length
    }
  }

  async dispose(): Promise<void> {
    for (const { worker } of this.workers) {
      await worker.terminate()
    }
    this.workers = []
    this.queue = []
    log.info('WorkerPool disposed')
  }
}
```

- [ ] **Step 3: 实现 AgentWorkerEntry（Worker 线程入口）**

```typescript
// src/main/worker/AgentWorkerEntry.ts
import { parentPort } from 'worker_threads'
import type { WorkerRequest, WorkerResponse, WorkerResult } from './WorkerProtocol'

// Worker 线程内重建 LLM 客户端（轻量级，只需 HTTP 调用能力）
async function createWorkerLLMClient(config: WorkerRequest['llmConfig']) {
  // 在 Worker 线程内使用 fetch 直接调用 LLM API
  // 不能共享主线程的 RotatingClient 实例（跨线程不可序列化）
  return {
    async chat(params: { messages: any[]; temperature?: number; maxTokens?: number }) {
      const { default: Anthropic } = await import('@anthropic-ai/sdk')
      const client = new Anthropic({
        apiKey: config.apiKeys[0],
        baseURL: config.baseUrl
      })
      const response = await client.messages.create({
        model: config.model,
        max_tokens: params.maxTokens ?? 4096,
        messages: params.messages.filter((m: any) => m.role !== 'system').map((m: any) => ({
          role: m.role,
          content: m.content
        })),
        system: params.messages.filter((m: any) => m.role === 'system').map((m: any) => m.content).join('\n\n'),
        temperature: params.temperature
      })
      return {
        content: response.content.map((c: any) => c.text).join(''),
        usage: {
          promptTokens: response.usage.input_tokens,
          completionTokens: response.usage.output_tokens
        }
      }
    }
  }
}

parentPort?.on('message', async (request: WorkerRequest) => {
  if (request.type !== 'execute') return

  const startTime = Date.now()

  try {
    // 1. 创建 Worker 内的 LLM 客户端
    const llmClient = await createWorkerLLMClient(request.llmConfig)

    // 2. 构建消息
    const messages: any[] = [
      { role: 'system', content: request.agentConfig.systemPrompt }
    ]
    if (request.context.memories.length > 0) {
      messages.push({
        role: 'system',
        content: `相关历史记忆:\n${request.context.memories.join('\n---\n')}`
      })
    }
    messages.push({ role: 'user', content: request.task.description })

    // 3. 调用 LLM
    const response = await llmClient.chat({ messages, temperature: 0.3 })

    // 4. 返回结果
    const result: WorkerResult = {
      taskId: request.taskId,
      agentName: request.agentName,
      status: 'completed',
      output: response.content,
      summary: `${request.agentName} 完成: ${request.task.description.slice(0, 50)}...`,
      usage: response.usage,
      durationMs: Date.now() - startTime
    }

    parentPort?.postMessage({
      type: 'result',
      taskId: request.taskId,
      data: result
    } satisfies WorkerResponse)
  } catch (err: any) {
    parentPort?.postMessage({
      type: 'error',
      taskId: request.taskId,
      data: { message: err.message, stack: err.stack }
    } satisfies WorkerResponse)
  }
})
```

- [ ] **Step 4: Worker 模块导出**

```typescript
// src/main/worker/index.ts
export { WorkerPool } from './WorkerPool'
export type { WorkerRequest, WorkerResponse, WorkerResult } from './WorkerProtocol'
```

- [ ] **Step 5: 注入 WorkerPool 到 CoordinatorAgent**

在 `CoordinatorAgent.ts` 中添加注入方法（Phase 3 已预留 `workerPool` 字段）：

```typescript
// 在 CoordinatorAgent 类中添加:
import { WorkerPool } from '../worker/WorkerPool'

/** Phase 6: 注入 WorkerPool，启用混合执行 */
setWorkerPool(pool: WorkerPool): void {
  this.workerPool = pool
  log.info({ userId: this.userId }, 'WorkerPool injected, hybrid execution enabled')
}
```

在 `bootstrap.ts` 中注入：

```typescript
// bootstrap.ts 追加 (Phase 6):
import { WorkerPool } from './worker/WorkerPool'

// 在 coordinatorFactory 中:
const workerPool = new WorkerPool(3, {
  provider: config.llm.executor.provider,
  apiKeys: config.llm.executor.apiKeys,
  baseUrl: config.llm.executor.baseUrl,
  model: config.llm.executor.defaultModel
})

const coordinatorFactory = (userId: string) => {
  const coordinator = new CoordinatorAgent(userId, routerClient, executorClient)
  coordinator.setWorkerPool(workerPool)  // 注入 WorkerPool
  // ... 其余注册逻辑不变
}
```

- [ ] **Step 6: 写 WorkerPool 测试**

```typescript
// tests/unit/worker/worker-pool.test.ts
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { WorkerPool } from '../../../src/main/worker/WorkerPool'

// 注意: 真正的 Worker Thread 测试需要构建后的 JS 文件
// 这里测试 pool 的调度逻辑

describe('WorkerPool', () => {
  it('should report correct status', () => {
    const pool = new WorkerPool(2, {
      provider: 'claude', apiKeys: ['test'],
      baseUrl: 'http://localhost', model: 'test'
    })
    const status = pool.getStatus()
    expect(status.total).toBe(2)
    expect(status.busy).toBe(0)
    expect(status.queued).toBe(0)
    pool.dispose()
  })

  it('should dispose cleanly', async () => {
    const pool = new WorkerPool(1, {
      provider: 'claude', apiKeys: ['test'],
      baseUrl: 'http://localhost', model: 'test'
    })
    await pool.dispose()
    expect(pool.getStatus().total).toBe(0)
  })
})
```

- [ ] **Step 7: 运行测试**

```bash
npx vitest run tests/unit/worker/
npx vitest run tests/unit/agent/
```
Expected: ALL PASS

- [ ] **Step 8: Commit**

```bash
git add -A
git commit -m "feat: worker thread pool - WorkerProtocol, WorkerPool, AgentWorkerEntry, hybrid execution"
```
