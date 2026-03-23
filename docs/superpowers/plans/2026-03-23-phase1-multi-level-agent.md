# Phase 1: 多层级 Agent 基础架构 实现计划

> **For agentic workers:** REQUIRED: Use superpowers:subagent-driven-development (if subagents available) or superpowers:executing-plans to implement this plan. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 将 Nexora 现有的扁平 Agent 架构重构为三层层级制（Director → Manager → Worker），支持纵向指令链和横向经理协作。

**Architecture:** 从现有 SubAgent 提取 BaseAgent 基类，创建 DirectorAgent 替代 CoordinatorAgent，引入 ManagerAgent 中间层。四个经理各管理现有的 Worker。AgentBus 扩展支持层级拓扑和定向订阅。TaskPlanner + PlanExecutor 替代现有 TaskDispatcher + TaskCollector。

**Tech Stack:** TypeScript, Electron, Vitest, better-sqlite3

**Spec:** `docs/superpowers/specs/2026-03-23-multi-level-agent-collaboration-design.md`

---

## Chunk 1: BaseAgent 基类与 WorkerAgent

### Task 1: BaseAgent — 从 SubAgent 重命名并提取基类

**Files:**
- Create: `src/main/agent/BaseAgent.ts`
- Modify: `src/main/agent/SubAgent.ts` (改为 re-export alias)
- Test: `src/test/agent/BaseAgent.test.ts`

- [ ] **Step 1: 创建测试文件**

```typescript
// src/test/agent/BaseAgent.test.ts
import { describe, it, expect, vi } from 'vitest'
import { BaseAgent } from '@main/agent/BaseAgent'
import type { AgentConfig, AgentTask, AgentContext, AgentTaskResult } from '@main/agent/types'

// BaseAgent 是抽象类，创建一个测试子类
class TestAgent extends BaseAgent {
  async run(task: AgentTask, context: AgentContext): Promise<AgentTaskResult> {
    return {
      taskId: task.id,
      agentName: this.config.name,
      status: 'completed',
      output: 'test output',
      summary: 'test',
      usage: { promptTokens: 0, completionTokens: 0, totalTokens: 0 },
      durationMs: 0,
    }
  }
}

describe('BaseAgent', () => {
  it('should create instance with config', () => {
    const bus = { on: vi.fn(), emit: vi.fn(), off: vi.fn() } as any
    const agent = new TestAgent(
      { name: 'test', description: 'Test agent', systemPrompt: 'You are a test agent', capabilities: [], tools: [] },
      bus
    )
    expect(agent.config.name).toBe('test')
  })

  it('should execute task and return result', async () => {
    const bus = { on: vi.fn(), emit: vi.fn(), off: vi.fn() } as any
    const agent = new TestAgent(
      { name: 'test', description: 'Test', systemPrompt: '', capabilities: [], tools: [] },
      bus
    )
    const task: AgentTask = { id: 't1', type: 'test', description: 'test task', input: '', priority: 'medium' }
    const context = { userId: 'u1', workspaceId: 'w1', conversationId: 'c1' } as AgentContext
    const result = await agent.execute(task, context)
    expect(result.status).toBe('completed')
    expect(result.agentName).toBe('test')
  })
})
```

- [ ] **Step 2: 运行测试确认失败**

Run: `npx vitest run src/test/agent/BaseAgent.test.ts`
Expected: FAIL — `Cannot find module '@main/agent/BaseAgent'`

- [ ] **Step 3: 创建 BaseAgent.ts（从 SubAgent.ts 复制并重命名类）**

将 `src/main/agent/SubAgent.ts` 的全部内容复制到 `src/main/agent/BaseAgent.ts`，仅将类名从 `SubAgent` 改为 `BaseAgent`。保留所有方法不变（`execute`, `run`, `buildMessages`, `executeTool`, `resolveTools`, `cancelledResult`）。

```typescript
// src/main/agent/BaseAgent.ts
// 完整复制 SubAgent.ts 的内容，类名改为 BaseAgent
import type { AgentConfig, AgentContext, AgentTask, AgentTaskResult, AgentEvent } from './types'
import type { AgentBus } from './AgentBus'
import type { LLMMessage, ToolDefinition, ToolResult } from '../llm/types'

export class BaseAgent {
  public config: AgentConfig
  protected bus: AgentBus

  constructor(config: AgentConfig, bus: AgentBus) {
    // ... 与 SubAgent 完全相同
  }

  async execute(task: AgentTask, context: AgentContext): Promise<AgentTaskResult> {
    // ... 与 SubAgent 完全相同
  }

  protected async run(task: AgentTask, context: AgentContext): Promise<AgentTaskResult> {
    // ... LLM 循环逻辑与 SubAgent 完全相同
  }

  protected buildMessages(task: AgentTask, context: AgentContext): LLMMessage[] {
    // ... 与 SubAgent 完全相同
  }

  // ... 其余 private 方法完全相同
}
```

注意：这一步是 **纯复制+重命名**，不增删任何逻辑。

- [ ] **Step 4: 将 SubAgent.ts 改为 re-export alias**

```typescript
// src/main/agent/SubAgent.ts
// @deprecated Use BaseAgent instead
export { BaseAgent as SubAgent } from './BaseAgent'
```

- [ ] **Step 5: 运行测试确认通过**

Run: `npx vitest run src/test/agent/BaseAgent.test.ts`
Expected: PASS

- [ ] **Step 6: 运行全量测试确认无破坏**

Run: `npx vitest run`
Expected: 所有现有测试通过（SubAgent alias 确保向后兼容）

- [ ] **Step 7: 提交**

```bash
git add src/main/agent/BaseAgent.ts src/main/agent/SubAgent.ts src/test/agent/BaseAgent.test.ts
git commit -m "refactor: extract BaseAgent from SubAgent (rename, keep alias)"
```

---

### Task 2: WorkerAgent — 员工基类

**Files:**
- Create: `src/main/agent/WorkerAgent.ts`
- Test: `src/test/agent/WorkerAgent.test.ts`

- [ ] **Step 1: 创建测试文件**

```typescript
// src/test/agent/WorkerAgent.test.ts
import { describe, it, expect, vi } from 'vitest'
import { WorkerAgent } from '@main/agent/WorkerAgent'

describe('WorkerAgent', () => {
  it('should restrict tools to allowedTools', () => {
    const bus = { on: vi.fn(), emit: vi.fn(), off: vi.fn() } as any
    const agent = new WorkerAgent(
      {
        name: 'search_agent',
        description: 'Search agent',
        systemPrompt: 'You search the web',
        capabilities: ['search'],
        tools: ['http_request', 'web_search', 'run_command'],
      },
      bus,
      {
        managerName: 'research_mgr',
        allowedTools: ['http_request', 'web_search'],
      }
    )
    expect(agent.allowedTools).toEqual(['http_request', 'web_search'])
    expect(agent.managerName).toBe('research_mgr')
    expect(agent.layer).toBe('worker')
  })

  it('should filter tools in resolveTools to only allowed ones', () => {
    const bus = { on: vi.fn(), emit: vi.fn(), off: vi.fn() } as any
    const agent = new WorkerAgent(
      {
        name: 'coding_agent',
        description: 'Coding agent',
        systemPrompt: '',
        capabilities: ['coding'],
        tools: ['file_operation', 'run_command', 'http_request'],
      },
      bus,
      {
        managerName: 'dev_mgr',
        allowedTools: ['file_operation', 'run_command'],
      }
    )
    // tools config 有 3 个，但 allowedTools 只有 2 个
    expect(agent.config.tools).toHaveLength(3)
    expect(agent.allowedTools).toHaveLength(2)
  })
})
```

- [ ] **Step 2: 运行测试确认失败**

Run: `npx vitest run src/test/agent/WorkerAgent.test.ts`
Expected: FAIL

- [ ] **Step 3: 实现 WorkerAgent**

```typescript
// src/main/agent/WorkerAgent.ts
import { BaseAgent } from './BaseAgent'
import type { AgentConfig, AgentContext, AgentTask, AgentTaskResult } from './types'
import type { AgentBus } from './AgentBus'

export interface WorkerAgentOptions {
  managerName: string
  allowedTools: string[]
}

export class WorkerAgent extends BaseAgent {
  public readonly managerName: string
  public readonly allowedTools: string[]
  public readonly layer = 'worker' as const

  constructor(config: AgentConfig, bus: AgentBus, options: WorkerAgentOptions) {
    super(config, bus)
    this.managerName = options.managerName
    this.allowedTools = options.allowedTools
  }

  protected resolveTools(context: AgentContext) {
    // 只返回 allowedTools 中允许的工具
    const allTools = super.resolveTools(context)
    return allTools.filter(t => this.allowedTools.includes(t.name))
  }
}
```

注意：`resolveTools` 在 BaseAgent 中是 `private`。实现时需要将 BaseAgent 中的 `resolveTools` 改为 `protected`，以便 WorkerAgent 覆写。

- [ ] **Step 4: 修改 BaseAgent.ts 将 resolveTools 改为 protected**

```typescript
// src/main/agent/BaseAgent.ts 中
// 将 private resolveTools(...) 改为 protected resolveTools(...)
protected resolveTools(context: AgentContext): ToolDefinition[] {
  // ... 原有逻辑不变
}
```

- [ ] **Step 5: 运行测试确认通过**

Run: `npx vitest run src/test/agent/WorkerAgent.test.ts`
Expected: PASS

- [ ] **Step 6: 提交**

```bash
git add src/main/agent/WorkerAgent.ts src/main/agent/BaseAgent.ts src/test/agent/WorkerAgent.test.ts
git commit -m "feat: add WorkerAgent with tool restriction"
```

---

### Task 3: 迁移现有 CodingAgent 为 WorkerAgent 子类

**Files:**
- Modify: `src/main/agent/builtin/CodingAgent.ts`
- Modify: `src/main/agent/builtin/ResearchAgent.ts`
- Modify: `src/main/agent/builtin/FileAgent.ts`
- Modify: `src/main/agent/builtin/SummaryAgent.ts`

- [ ] **Step 1: 改造 CodingAgent**

```typescript
// src/main/agent/builtin/CodingAgent.ts
import { WorkerAgent } from '../WorkerAgent'
import type { AgentBus } from '../AgentBus'

export class CodingAgent extends WorkerAgent {
  constructor(bus: AgentBus) {
    super(
      {
        name: 'coding',
        description: '编写、审查和重构代码',
        systemPrompt: '你是一个专业的编程助手...',
        capabilities: ['coding', 'review', 'refactor'],
        tools: ['run_command', 'file_operation'],
        execution: 'worker',
      },
      bus,
      {
        managerName: 'dev_mgr',
        allowedTools: ['run_command', 'file_operation'],
      }
    )
  }
}
```

- [ ] **Step 2: 同样改造 ResearchAgent, FileAgent, SummaryAgent**

每个按相同模式改为 WorkerAgent 子类：
- `ResearchAgent` → managerName: `'research_mgr'`, allowedTools: `['http_request']`
- `FileAgent` → managerName: `'content_mgr'`, allowedTools: `['file_operation']`
- `SummaryAgent` → managerName: `'research_mgr'`, allowedTools: `[]`

保留各自现有的 systemPrompt 和 capabilities 不变。

- [ ] **Step 3: 运行全量测试确认无破坏**

Run: `npx vitest run`
Expected: 所有测试通过

- [ ] **Step 4: 提交**

```bash
git add src/main/agent/builtin/
git commit -m "refactor: migrate builtin agents to WorkerAgent subclass"
```

---

## Chunk 2: AgentBus 层级扩展与 ManagerAgent

### Task 4: AgentBus 层级拓扑注册与定向订阅

**Files:**
- Modify: `src/main/agent/AgentBus.ts`
- Create: `src/test/agent/AgentBus.hierarchy.test.ts`

- [ ] **Step 1: 创建测试文件**

```typescript
// src/test/agent/AgentBus.hierarchy.test.ts
import { describe, it, expect, vi } from 'vitest'
import { AgentBus } from '@main/agent/AgentBus'

describe('AgentBus hierarchy', () => {
  function createBusWithHierarchy() {
    const bus = new AgentBus()
    bus.registerHierarchy([
      { name: 'director', layer: 'director', subordinates: ['mgr_a', 'mgr_b'], peers: [] },
      { name: 'mgr_a', layer: 'manager', superior: 'director', subordinates: ['worker_1'], peers: ['mgr_b'] },
      { name: 'mgr_b', layer: 'manager', superior: 'director', subordinates: ['worker_2'], peers: ['mgr_a'] },
      { name: 'worker_1', layer: 'worker', superior: 'mgr_a', subordinates: [], peers: [] },
      { name: 'worker_2', layer: 'worker', superior: 'mgr_b', subordinates: [], peers: [] },
    ])
    return bus
  }

  it('should register hierarchy and query relations', () => {
    const bus = createBusWithHierarchy()
    expect(bus.getRelation('mgr_a')?.superior).toBe('director')
    expect(bus.getRelation('mgr_a')?.peers).toEqual(['mgr_b'])
  })

  it('onFromSuperior should only receive events from superior', () => {
    const bus = createBusWithHierarchy()
    const handler = vi.fn()
    bus.onFromSuperior('mgr_a', handler)

    bus.emit({ type: 'task.assign', source: 'director', target: 'mgr_a', taskId: 't1', data: {} })
    bus.emit({ type: 'task.assign', source: 'mgr_b', target: 'mgr_a', taskId: 't2', data: {} })

    expect(handler).toHaveBeenCalledTimes(1)
    expect(handler.mock.calls[0][0].taskId).toBe('t1')
  })

  it('onFromPeer should only receive events from peers', () => {
    const bus = createBusWithHierarchy()
    const handler = vi.fn()
    bus.onFromPeer('mgr_a', handler)

    bus.emit({ type: 'collab.request', source: 'mgr_b', target: 'mgr_a', taskId: 'c1', data: {} })
    bus.emit({ type: 'collab.request', source: 'director', target: 'mgr_a', taskId: 'c2', data: {} })

    expect(handler).toHaveBeenCalledTimes(1)
    expect(handler.mock.calls[0][0].taskId).toBe('c1')
  })

  it('broadcast should reach all agents', () => {
    const bus = createBusWithHierarchy()
    const handlers = { mgr_a: vi.fn(), mgr_b: vi.fn(), worker_1: vi.fn() }
    bus.on('broadcast.cancel', handlers.mgr_a)
    bus.on('broadcast.cancel', handlers.mgr_b)
    bus.on('broadcast.cancel', handlers.worker_1)

    bus.broadcast('broadcast.cancel', { reason: 'user cancelled' })

    expect(handlers.mgr_a).toHaveBeenCalledTimes(1)
    expect(handlers.mgr_b).toHaveBeenCalledTimes(1)
    expect(handlers.worker_1).toHaveBeenCalledTimes(1)
  })
})
```

- [ ] **Step 2: 运行测试确认失败**

Run: `npx vitest run src/test/agent/AgentBus.hierarchy.test.ts`
Expected: FAIL

- [ ] **Step 3: 实现 AgentBus 层级扩展**

在 `src/main/agent/AgentBus.ts` 中新增：

```typescript
export interface AgentRelation {
  name: string
  layer: 'director' | 'manager' | 'worker'
  superior?: string
  subordinates: string[]
  peers: string[]
}

// 在 AgentBus class 中新增：
private hierarchy = new Map<string, AgentRelation>()

registerHierarchy(relations: AgentRelation[]): void {
  for (const r of relations) {
    this.hierarchy.set(r.name, r)
  }
}

getRelation(agentName: string): AgentRelation | undefined {
  return this.hierarchy.get(agentName)
}

onFromSuperior(agentName: string, handler: (event: AgentEvent) => void): void {
  const relation = this.hierarchy.get(agentName)
  if (!relation?.superior) return
  const superiorName = relation.superior
  this.on('*', (event: AgentEvent) => {
    if (event.source === superiorName && event.target === agentName) {
      handler(event)
    }
  })
}

onFromSubordinate(agentName: string, handler: (event: AgentEvent) => void): void {
  const relation = this.hierarchy.get(agentName)
  if (!relation) return
  const subs = new Set(relation.subordinates)
  this.on('*', (event: AgentEvent) => {
    if (subs.has(event.source) && event.target === agentName) {
      handler(event)
    }
  })
}

onFromPeer(agentName: string, handler: (event: AgentEvent) => void): void {
  const relation = this.hierarchy.get(agentName)
  if (!relation) return
  const peers = new Set(relation.peers)
  this.on('*', (event: AgentEvent) => {
    if (peers.has(event.source) && event.target === agentName) {
      handler(event)
    }
  })
}

broadcast(eventType: string, data: Record<string, unknown>): void {
  this.emit({ type: eventType as any, source: 'broadcast', target: '*', taskId: '', data })
}
```

同时需要在 `AgentEvent` 接口中新增 `source` 和 `target` 可选字段（`types.ts`）。

- [ ] **Step 4: 更新 types.ts 中 AgentEvent 接口**

```typescript
// src/main/agent/types.ts 中 AgentEvent 新增字段
export interface AgentEvent {
  type: AgentEventType
  taskId: string
  agentName?: string
  data?: unknown
  source?: string   // 新增：发送方 Agent 名称
  target?: string   // 新增：接收方 Agent 名称（'*' 表示广播）
}
```

- [ ] **Step 5: 运行测试确认通过**

Run: `npx vitest run src/test/agent/AgentBus.hierarchy.test.ts`
Expected: PASS

- [ ] **Step 6: 运行全量测试确认无破坏**

Run: `npx vitest run`
Expected: 所有测试通过

- [ ] **Step 7: 提交**

```bash
git add src/main/agent/AgentBus.ts src/main/agent/types.ts src/test/agent/AgentBus.hierarchy.test.ts
git commit -m "feat: add hierarchy topology registration and directed subscriptions to AgentBus"
```

---

### Task 5: ManagerAgent — 经理基类

**Files:**
- Create: `src/main/agent/ManagerAgent.ts`
- Test: `src/test/agent/ManagerAgent.test.ts`

- [ ] **Step 1: 创建测试文件**

```typescript
// src/test/agent/ManagerAgent.test.ts
import { describe, it, expect, vi } from 'vitest'
import { ManagerAgent } from '@main/agent/ManagerAgent'
import { WorkerAgent } from '@main/agent/WorkerAgent'
import type { AgentTask, AgentContext } from '@main/agent/types'

class TestManager extends ManagerAgent {
  // 具体经理子类
}

describe('ManagerAgent', () => {
  const mockBus = { on: vi.fn(), emit: vi.fn(), off: vi.fn(), onFromSuperior: vi.fn(), onFromPeer: vi.fn(), getRelation: vi.fn() } as any

  it('should register workers', () => {
    const mgr = new TestManager(
      { name: 'test_mgr', description: 'Test Manager', systemPrompt: '', capabilities: [], tools: [] },
      mockBus,
      { directorName: 'director' }
    )
    const worker = new WorkerAgent(
      { name: 'worker_1', description: '', systemPrompt: '', capabilities: [], tools: [] },
      mockBus,
      { managerName: 'test_mgr', allowedTools: [] }
    )
    mgr.registerWorker(worker)
    expect(mgr.getWorker('worker_1')).toBe(worker)
    expect(mgr.listWorkers()).toHaveLength(1)
  })

  it('should have layer = manager', () => {
    const mgr = new TestManager(
      { name: 'test_mgr', description: '', systemPrompt: '', capabilities: [], tools: [] },
      mockBus,
      { directorName: 'director' }
    )
    expect(mgr.layer).toBe('manager')
  })

  it('should delegate task to worker', async () => {
    const mgr = new TestManager(
      { name: 'test_mgr', description: '', systemPrompt: '', capabilities: [], tools: [] },
      mockBus,
      { directorName: 'director' }
    )
    const worker = new WorkerAgent(
      { name: 'worker_1', description: '', systemPrompt: '', capabilities: [], tools: [] },
      mockBus,
      { managerName: 'test_mgr', allowedTools: [] }
    )
    worker.execute = vi.fn().mockResolvedValue({ taskId: 't1', status: 'completed', output: 'done' })
    mgr.registerWorker(worker)

    const task: AgentTask = { id: 't1', type: 'test', description: 'test', input: '', priority: 'medium' }
    const ctx = { userId: 'u1', workspaceId: 'w1', conversationId: 'c1' } as AgentContext
    const result = await mgr.delegateToWorker('worker_1', task, ctx)
    expect(result.status).toBe('completed')
    expect(worker.execute).toHaveBeenCalledWith(task, ctx)
  })
})
```

- [ ] **Step 2: 运行测试确认失败**

Run: `npx vitest run src/test/agent/ManagerAgent.test.ts`
Expected: FAIL

- [ ] **Step 3: 实现 ManagerAgent**

```typescript
// src/main/agent/ManagerAgent.ts
import { BaseAgent } from './BaseAgent'
import type { WorkerAgent } from './WorkerAgent'
import type { AgentConfig, AgentContext, AgentTask, AgentTaskResult } from './types'
import type { AgentBus } from './AgentBus'

export interface ManagerAgentOptions {
  directorName: string
}

export class ManagerAgent extends BaseAgent {
  public readonly directorName: string
  public readonly layer = 'manager' as const
  private workers = new Map<string, WorkerAgent>()

  constructor(config: AgentConfig, bus: AgentBus, options: ManagerAgentOptions) {
    super(config, bus)
    this.directorName = options.directorName
  }

  registerWorker(worker: WorkerAgent): void {
    this.workers.set(worker.config.name, worker)
  }

  getWorker(name: string): WorkerAgent | undefined {
    return this.workers.get(name)
  }

  listWorkers(): WorkerAgent[] {
    return Array.from(this.workers.values())
  }

  async delegateToWorker(
    workerName: string,
    task: AgentTask,
    context: AgentContext
  ): Promise<AgentTaskResult> {
    const worker = this.workers.get(workerName)
    if (!worker) {
      throw new Error(`Worker "${workerName}" not found in manager "${this.config.name}"`)
    }

    this.bus.emit({
      type: 'task.assign' as any,
      source: this.config.name,
      target: workerName,
      taskId: task.id,
      data: { description: task.description },
    })

    const result = await worker.execute(task, context)

    this.bus.emit({
      type: 'task.report' as any,
      source: workerName,
      target: this.config.name,
      taskId: task.id,
      data: { status: result.status },
    })

    return result
  }

  async requestCollaboration(
    peerName: string,
    request: { type: string; payload: unknown },
    timeoutMs = 120_000
  ): Promise<unknown> {
    const collabId = `collab_${Date.now()}`
    this.bus.emit({
      type: 'collab.request' as any,
      source: this.config.name,
      target: peerName,
      taskId: collabId,
      data: request,
    })

    return new Promise((resolve, reject) => {
      const timeout = setTimeout(() => reject(new Error('Collaboration timeout')), timeoutMs)
      this.bus.on('collab.response' as any, (event) => {
        if (event.taskId === collabId && event.source === peerName) {
          clearTimeout(timeout)
          resolve(event.data)
        }
      })
    })
  }
}
```

- [ ] **Step 4: 运行测试确认通过**

Run: `npx vitest run src/test/agent/ManagerAgent.test.ts`
Expected: PASS

- [ ] **Step 5: 提交**

```bash
git add src/main/agent/ManagerAgent.ts src/test/agent/ManagerAgent.test.ts
git commit -m "feat: add ManagerAgent with worker delegation and peer collaboration"
```

---

### Task 6: 四个具体 Manager 实现

**Files:**
- Create: `src/main/agent/builtin/managers/ResearchManager.ts`
- Create: `src/main/agent/builtin/managers/DevManager.ts`
- Create: `src/main/agent/builtin/managers/ContentManager.ts`
- Create: `src/main/agent/builtin/managers/DataManager.ts`
- Test: `src/test/agent/managers/managers.test.ts`

- [ ] **Step 1: 创建测试文件**

```typescript
// src/test/agent/managers/managers.test.ts
import { describe, it, expect, vi } from 'vitest'
import { ResearchManager } from '@main/agent/builtin/managers/ResearchManager'
import { DevManager } from '@main/agent/builtin/managers/DevManager'
import { ContentManager } from '@main/agent/builtin/managers/ContentManager'
import { DataManager } from '@main/agent/builtin/managers/DataManager'

const mockBus = { on: vi.fn(), emit: vi.fn(), off: vi.fn(), onFromSuperior: vi.fn(), onFromPeer: vi.fn(), getRelation: vi.fn() } as any

describe('Builtin Managers', () => {
  it('ResearchManager should have correct config', () => {
    const mgr = new ResearchManager(mockBus)
    expect(mgr.config.name).toBe('research_mgr')
    expect(mgr.layer).toBe('manager')
    expect(mgr.directorName).toBe('director')
  })

  it('DevManager should have correct config', () => {
    const mgr = new DevManager(mockBus)
    expect(mgr.config.name).toBe('dev_mgr')
  })

  it('ContentManager should have correct config', () => {
    const mgr = new ContentManager(mockBus)
    expect(mgr.config.name).toBe('content_mgr')
  })

  it('DataManager should have correct config', () => {
    const mgr = new DataManager(mockBus)
    expect(mgr.config.name).toBe('data_mgr')
  })
})
```

- [ ] **Step 2: 运行测试确认失败**

Run: `npx vitest run src/test/agent/managers/managers.test.ts`
Expected: FAIL

- [ ] **Step 3: 实现四个 Manager**

```typescript
// src/main/agent/builtin/managers/ResearchManager.ts
import { ManagerAgent } from '../../ManagerAgent'
import type { AgentBus } from '../../AgentBus'

export class ResearchManager extends ManagerAgent {
  constructor(bus: AgentBus) {
    super(
      {
        name: 'research_mgr',
        description: '研究部经理，管理信息搜集和分析团队，负责竞品调研、数据采集和研究报告',
        systemPrompt: `你是研究部经理。你的职责是：
1. 理解上级分配的研究任务
2. 将任务拆分给下属员工（SearchAgent 负责搜索，AnalystAgent 负责分析）
3. 汇总员工的工作成果
4. 需要数据分析时，可向 DataManager 发起协作请求`,
        capabilities: ['research', 'analysis', 'report'],
        tools: [],
      },
      bus,
      { directorName: 'director' }
    )
  }
}
```

DevManager、ContentManager、DataManager 按相同模式实现，各自设置对应的 name、description、systemPrompt。

- [ ] **Step 4: 运行测试确认通过**

Run: `npx vitest run src/test/agent/managers/managers.test.ts`
Expected: PASS

- [ ] **Step 5: 提交**

```bash
git add src/main/agent/builtin/managers/
git commit -m "feat: add four builtin ManagerAgents"
```

---

## Chunk 3: TaskPlanner, PlanExecutor 与 DirectorAgent

### Task 7: TaskPlanner — 任务规划器

**Files:**
- Create: `src/main/agent/TaskPlanner.ts`
- Test: `src/test/agent/TaskPlanner.test.ts`

- [ ] **Step 1: 创建测试文件**

```typescript
// src/test/agent/TaskPlanner.test.ts
import { describe, it, expect, vi } from 'vitest'
import { TaskPlanner } from '@main/agent/TaskPlanner'
import type { TaskPlan } from '@main/agent/TaskPlanner'

describe('TaskPlanner', () => {
  it('should create a plan from LLM response', async () => {
    const mockLLM = {
      chat: vi.fn().mockResolvedValue({
        content: JSON.stringify({
          goal: '竞品分析报告',
          steps: [
            { id: 's1', description: '搜集竞品信息', assignTo: 'research_mgr', dependsOn: [], priority: 'high', expectedOutput: '竞品列表' },
            { id: 's2', description: '撰写报告', assignTo: 'content_mgr', dependsOn: ['s1'], priority: 'medium', expectedOutput: '报告文档' },
          ],
        }),
        usage: { promptTokens: 100, completionTokens: 50, totalTokens: 150 },
      }),
    } as any

    const managers = new Map([
      ['research_mgr', { config: { name: 'research_mgr', description: '研究经理' } }],
      ['content_mgr', { config: { name: 'content_mgr', description: '内容经理' } }],
    ]) as any

    const planner = new TaskPlanner(mockLLM, managers)
    const plan = await planner.createPlan('分析竞品并写报告', { userId: 'u1' } as any)

    expect(plan.goal).toBe('竞品分析报告')
    expect(plan.steps).toHaveLength(2)
    expect(plan.steps[1].dependsOn).toEqual(['s1'])
  })

  it('should validate assignTo against available managers', async () => {
    const mockLLM = {
      chat: vi.fn().mockResolvedValue({
        content: JSON.stringify({
          goal: 'test',
          steps: [{ id: 's1', description: 'x', assignTo: 'nonexistent_mgr', dependsOn: [], priority: 'high', expectedOutput: 'x' }],
        }),
        usage: { promptTokens: 0, completionTokens: 0, totalTokens: 0 },
      }),
    } as any

    const managers = new Map([['research_mgr', { config: { name: 'research_mgr', description: '' } }]]) as any
    const planner = new TaskPlanner(mockLLM, managers)
    await expect(planner.createPlan('test', {} as any)).rejects.toThrow(/nonexistent_mgr/)
  })
})
```

- [ ] **Step 2: 运行测试确认失败**

Run: `npx vitest run src/test/agent/TaskPlanner.test.ts`
Expected: FAIL

- [ ] **Step 3: 实现 TaskPlanner**

```typescript
// src/main/agent/TaskPlanner.ts
import type { LLMClient } from '../llm/types'
import type { AgentContext } from './types'
import type { ManagerAgent } from './ManagerAgent'

export interface TaskStep {
  id: string
  description: string
  assignTo: string
  dependsOn: string[]
  priority: 'high' | 'medium' | 'low'
  expectedOutput: string
}

export interface TaskPlan {
  goal: string
  steps: TaskStep[]
}

export class TaskPlanner {
  constructor(
    private llmClient: LLMClient,
    private managers: Map<string, ManagerAgent>
  ) {}

  async createPlan(userRequest: string, context: AgentContext): Promise<TaskPlan> {
    const managerList = Array.from(this.managers.entries())
      .map(([name, mgr]) => `- ${name}: ${mgr.config.description}`)
      .join('\n')

    const prompt = `你是一个任务规划器。根据用户请求，制定执行计划。

可用经理:
${managerList}

用户请求: ${userRequest}

返回 JSON 格式的计划（严格遵循此结构）:
{
  "goal": "最终目标描述",
  "steps": [
    {
      "id": "s1",
      "description": "步骤描述",
      "assignTo": "经理名称（必须是上面列出的）",
      "dependsOn": [],
      "priority": "high|medium|low",
      "expectedOutput": "期望产出"
    }
  ]
}

只返回 JSON，不要其他内容。`

    const response = await this.llmClient.chat([
      { role: 'system', content: prompt },
      { role: 'user', content: userRequest },
    ])

    const plan: TaskPlan = JSON.parse(this.extractJson(response.content))
    this.validatePlan(plan)
    return plan
  }

  async replan(
    originalPlan: TaskPlan,
    completedResults: Map<string, StepResult>,
    failedStep: TaskStep,
    failureReason: string
  ): Promise<TaskPlan> {
    const completed = Array.from(completedResults.entries())
      .map(([id, r]) => `- ${id}: ${r.status} - ${r.output?.substring(0, 200)}`)
      .join('\n')

    const prompt = `原计划目标: ${originalPlan.goal}
已完成步骤:\n${completed}
失败步骤: ${failedStep.id} (${failedStep.description}) - 原因: ${failureReason}

请重新规划剩余步骤。返回 JSON 格式的新计划。`

    const response = await this.llmClient.chat([
      { role: 'system', content: '你是任务规划器，请根据已完成的进度和失败信息重新规划。' },
      { role: 'user', content: prompt },
    ])

    const plan: TaskPlan = JSON.parse(this.extractJson(response.content))
    this.validatePlan(plan)
    return plan
  }

  private validatePlan(plan: TaskPlan): void {
    const managerNames = new Set(this.managers.keys())
    for (const step of plan.steps) {
      if (!managerNames.has(step.assignTo)) {
        throw new Error(`Invalid plan: step "${step.id}" assigned to unknown manager "${step.assignTo}"`)
      }
    }
  }

  private extractJson(text: string): string {
    const match = text.match(/\{[\s\S]*\}/)
    if (!match) throw new Error('No JSON found in LLM response')
    return match[0]
  }
}

export interface StepResult {
  stepId: string
  status: 'completed' | 'failed'
  output: string
  agentName: string
  durationMs: number
  tokenUsage: { prompt: number; completion: number }
}
```

- [ ] **Step 4: 运行测试确认通过**

Run: `npx vitest run src/test/agent/TaskPlanner.test.ts`
Expected: PASS

- [ ] **Step 5: 提交**

```bash
git add src/main/agent/TaskPlanner.ts src/test/agent/TaskPlanner.test.ts
git commit -m "feat: add TaskPlanner with LLM-based plan generation and validation"
```

---

### Task 8: PlanExecutor — 计划执行调度器

**Files:**
- Create: `src/main/agent/PlanExecutor.ts`
- Test: `src/test/agent/PlanExecutor.test.ts`

- [ ] **Step 1: 创建测试文件**

```typescript
// src/test/agent/PlanExecutor.test.ts
import { describe, it, expect, vi } from 'vitest'
import { PlanExecutor } from '@main/agent/PlanExecutor'
import type { TaskPlan } from '@main/agent/TaskPlanner'

describe('PlanExecutor', () => {
  function createMockExecutor() {
    const assignToManager = vi.fn().mockResolvedValue({
      stepId: 's1', status: 'completed', output: 'done', agentName: 'mgr', durationMs: 100,
      tokenUsage: { prompt: 10, completion: 5 },
    })
    const bus = { emit: vi.fn(), on: vi.fn() } as any
    const executor = new PlanExecutor(assignToManager, bus)
    return { executor, assignToManager, bus }
  }

  it('should execute steps in dependency order', async () => {
    const { executor, assignToManager } = createMockExecutor()
    const plan: TaskPlan = {
      goal: 'test',
      steps: [
        { id: 's1', description: 'first', assignTo: 'mgr_a', dependsOn: [], priority: 'high', expectedOutput: '' },
        { id: 's2', description: 'second', assignTo: 'mgr_b', dependsOn: ['s1'], priority: 'medium', expectedOutput: '' },
      ],
    }

    const result = await executor.execute(plan)
    expect(result.status).toBe('completed')
    expect(assignToManager).toHaveBeenCalledTimes(2)
    // s1 先执行，s2 后执行
    expect(assignToManager.mock.calls[0][0].id).toBe('s1')
    expect(assignToManager.mock.calls[1][0].id).toBe('s2')
  })

  it('should execute independent steps in parallel', async () => {
    const callOrder: string[] = []
    const assignToManager = vi.fn().mockImplementation(async (step) => {
      callOrder.push(step.id)
      return { stepId: step.id, status: 'completed', output: '', agentName: '', durationMs: 0, tokenUsage: { prompt: 0, completion: 0 } }
    })
    const bus = { emit: vi.fn(), on: vi.fn() } as any
    const executor = new PlanExecutor(assignToManager, bus)

    const plan: TaskPlan = {
      goal: 'test',
      steps: [
        { id: 's1', description: 'a', assignTo: 'mgr_a', dependsOn: [], priority: 'high', expectedOutput: '' },
        { id: 's2', description: 'b', assignTo: 'mgr_b', dependsOn: [], priority: 'high', expectedOutput: '' },
        { id: 's3', description: 'c', assignTo: 'mgr_a', dependsOn: ['s1', 's2'], priority: 'medium', expectedOutput: '' },
      ],
    }

    const result = await executor.execute(plan)
    expect(result.status).toBe('completed')
    // s1 和 s2 在 s3 之前
    expect(callOrder.indexOf('s3')).toBeGreaterThan(callOrder.indexOf('s1'))
    expect(callOrder.indexOf('s3')).toBeGreaterThan(callOrder.indexOf('s2'))
  })
})
```

- [ ] **Step 2: 运行测试确认失败**

Run: `npx vitest run src/test/agent/PlanExecutor.test.ts`
Expected: FAIL

- [ ] **Step 3: 实现 PlanExecutor**

```typescript
// src/main/agent/PlanExecutor.ts
import type { TaskPlan, TaskStep, StepResult } from './TaskPlanner'
import type { AgentBus } from './AgentBus'

export interface PlanResult {
  goal: string
  status: 'completed' | 'partial' | 'failed'
  stepResults: StepResult[]
  totalDurationMs: number
  totalTokenUsage: { prompt: number; completion: number }
}

type AssignFn = (step: TaskStep, completedResults: Map<string, StepResult>) => Promise<StepResult>

export class PlanExecutor {
  private maxReplanAttempts = 2

  constructor(
    private assignToManager: AssignFn,
    private bus: AgentBus
  ) {}

  async execute(plan: TaskPlan, replanCount = 0): Promise<PlanResult> {
    const results = new Map<string, StepResult>()
    const pending = new Set(plan.steps.map(s => s.id))
    const startTime = Date.now()

    while (pending.size > 0) {
      const ready = plan.steps.filter(
        s => pending.has(s.id) && s.dependsOn.every(dep => results.has(dep))
      )

      if (ready.length === 0 && pending.size > 0) break // 死锁

      const execResults = await Promise.allSettled(
        ready.map(step => this.assignToManager(step, results))
      )

      for (let i = 0; i < ready.length; i++) {
        const step = ready[i]
        const execResult = execResults[i]

        if (execResult.status === 'fulfilled') {
          results.set(step.id, execResult.value)
        } else {
          results.set(step.id, {
            stepId: step.id,
            status: 'failed',
            output: String(execResult.reason),
            agentName: step.assignTo,
            durationMs: 0,
            tokenUsage: { prompt: 0, completion: 0 },
          })
        }
        pending.delete(step.id)
      }
    }

    return this.aggregateResults(plan, results, startTime)
  }

  private aggregateResults(
    plan: TaskPlan,
    results: Map<string, StepResult>,
    startTime: number
  ): PlanResult {
    const allResults = Array.from(results.values())
    const hasFailure = allResults.some(r => r.status === 'failed')
    const allFailed = allResults.every(r => r.status === 'failed')

    return {
      goal: plan.goal,
      status: allFailed ? 'failed' : hasFailure ? 'partial' : 'completed',
      stepResults: allResults,
      totalDurationMs: Date.now() - startTime,
      totalTokenUsage: allResults.reduce(
        (acc, r) => ({
          prompt: acc.prompt + r.tokenUsage.prompt,
          completion: acc.completion + r.tokenUsage.completion,
        }),
        { prompt: 0, completion: 0 }
      ),
    }
  }
}
```

- [ ] **Step 4: 运行测试确认通过**

Run: `npx vitest run src/test/agent/PlanExecutor.test.ts`
Expected: PASS

- [ ] **Step 5: 提交**

```bash
git add src/main/agent/PlanExecutor.ts src/test/agent/PlanExecutor.test.ts
git commit -m "feat: add PlanExecutor with dependency-aware parallel scheduling"
```

---

### Task 9: DirectorAgent — 总监（替代 CoordinatorAgent）

**Files:**
- Create: `src/main/agent/DirectorAgent.ts`
- Test: `src/test/agent/DirectorAgent.test.ts`

- [ ] **Step 1: 创建测试文件**

```typescript
// src/test/agent/DirectorAgent.test.ts
import { describe, it, expect, vi } from 'vitest'
import { DirectorAgent } from '@main/agent/DirectorAgent'

describe('DirectorAgent', () => {
  it('should register managers and maintain hierarchy', () => {
    const mockBus = { registerHierarchy: vi.fn(), on: vi.fn(), emit: vi.fn(), off: vi.fn() } as any
    const mockRouter = { chat: vi.fn() } as any
    const mockExecutor = { chat: vi.fn() } as any

    const director = new DirectorAgent('user1', mockRouter, mockExecutor, mockBus)
    expect(director.layer).toBe('director')
    expect(director.config.name).toBe('director')
  })

  it('should maintain handleMessage interface compatible with CoordinatorAgent', () => {
    const mockBus = { registerHierarchy: vi.fn(), on: vi.fn(), emit: vi.fn(), off: vi.fn() } as any
    const mockRouter = { chat: vi.fn() } as any
    const mockExecutor = { chat: vi.fn() } as any

    const director = new DirectorAgent('user1', mockRouter, mockExecutor, mockBus)
    expect(typeof director.handleMessage).toBe('function')
    expect(typeof director.cancelTask).toBe('function')
    expect(typeof director.cancelAll).toBe('function')
    expect(typeof director.dispose).toBe('function')
  })
})
```

- [ ] **Step 2: 运行测试确认失败**

Run: `npx vitest run src/test/agent/DirectorAgent.test.ts`
Expected: FAIL

- [ ] **Step 3: 实现 DirectorAgent**

```typescript
// src/main/agent/DirectorAgent.ts
import { BaseAgent } from './BaseAgent'
import { ManagerAgent } from './ManagerAgent'
import { TaskPlanner } from './TaskPlanner'
import { PlanExecutor } from './PlanExecutor'
import { IntentClassifier } from './IntentClassifier'
import { ConcurrencyLimiter } from './ConcurrencyLimiter'
import type { AgentBus, AgentRelation } from './AgentBus'
import type { AgentContext, AgentTask, AgentTaskResult } from './types'
import type { LLMClient } from '../llm/types'
import type { WorkerPool } from '../worker/WorkerPool'
import type { ToolRegistry } from '../tool/ToolRegistry'

export class DirectorAgent extends BaseAgent {
  public readonly layer = 'director' as const
  public managers = new Map<string, ManagerAgent>()
  public planner: TaskPlanner
  public classifier: IntentClassifier
  private planExecutor: PlanExecutor
  private limiter = new ConcurrencyLimiter(3)
  private activeTasks = new Map<string, AbortController>()
  private workerPool?: WorkerPool
  private toolRegistry?: ToolRegistry

  constructor(
    public userId: string,
    private routerClient: LLMClient,
    private executorClient: LLMClient,
    private bus: AgentBus
  ) {
    super(
      {
        name: 'director',
        description: '总监：理解用户意图，制定计划，分配给经理，汇总结果',
        systemPrompt: '',
        capabilities: [],
        tools: [],
      },
      bus
    )

    this.planner = new TaskPlanner(routerClient, this.managers)
    this.classifier = new IntentClassifier(routerClient, '')
    this.planExecutor = new PlanExecutor(
      (step, results) => this.executeStep(step, results),
      bus
    )
  }

  registerManager(manager: ManagerAgent): void {
    this.managers.set(manager.config.name, manager)
  }

  refreshClassifier(): void {
    const descriptions = Array.from(this.managers.values())
      .map(m => `${m.config.name}: ${m.config.description}`)
      .join('\n')
    this.classifier = new IntentClassifier(this.routerClient, descriptions)
  }

  setWorkerPool(pool: WorkerPool): void { this.workerPool = pool }
  setToolRegistry(registry: ToolRegistry): void { this.toolRegistry = registry }

  registerHierarchy(): void {
    const relations: AgentRelation[] = [
      {
        name: 'director',
        layer: 'director',
        subordinates: Array.from(this.managers.keys()),
        peers: [],
      },
    ]
    for (const [name, mgr] of this.managers) {
      const workerNames = mgr.listWorkers().map(w => w.config.name)
      const peerNames = Array.from(this.managers.keys()).filter(n => n !== name)
      relations.push({ name, layer: 'manager', superior: 'director', subordinates: workerNames, peers: peerNames })
      for (const worker of mgr.listWorkers()) {
        relations.push({ name: worker.config.name, layer: 'worker', superior: name, subordinates: [], peers: [] })
      }
    }
    this.bus.registerHierarchy(relations)
  }

  async handleMessage(message: string, context: AgentContext): Promise<string> {
    const intent = await this.classifier.classify(message)

    if (intent.type === 'quick_answer') {
      return this.quickAnswer(message, context)
    }

    const plan = await this.planner.createPlan(message, context)
    const result = await this.planExecutor.execute(plan)

    const outputs = result.stepResults
      .filter(r => r.status === 'completed')
      .map(r => r.output)
      .join('\n\n')

    return outputs || '任务执行完成，但没有产出。'
  }

  private async executeStep(step: any, completedResults: Map<string, any>): Promise<any> {
    const manager = this.managers.get(step.assignTo)
    if (!manager) throw new Error(`Manager "${step.assignTo}" not found`)

    const task: AgentTask = {
      id: `${step.id}_${Date.now()}`,
      type: 'plan_step',
      description: step.description,
      input: JSON.stringify({
        description: step.description,
        expectedOutput: step.expectedOutput,
        priorResults: Object.fromEntries(
          Array.from(completedResults.entries())
            .filter(([id]) => step.dependsOn?.includes(id))
            .map(([id, r]) => [id, r.output])
        ),
      }),
      priority: step.priority,
    }

    const context: AgentContext = {
      userId: this.userId,
      workspaceId: 'default',
      conversationId: `plan_${Date.now()}`,
      llmClient: this.executorClient,
      toolRegistry: this.toolRegistry,
    } as AgentContext

    const startTime = Date.now()
    const result = await manager.execute(task, context)

    return {
      stepId: step.id,
      status: result.status === 'completed' ? 'completed' : 'failed',
      output: result.output,
      agentName: manager.config.name,
      durationMs: Date.now() - startTime,
      tokenUsage: { prompt: result.usage?.promptTokens ?? 0, completion: result.usage?.completionTokens ?? 0 },
    }
  }

  private async quickAnswer(message: string, context: AgentContext): Promise<string> {
    const response = await this.executorClient.chat([
      { role: 'system', content: '你是一个智能助手，简洁准确地回答用户问题。' },
      { role: 'user', content: message },
    ])
    return response.content
  }

  cancelTask(taskId: string): boolean {
    const controller = this.activeTasks.get(taskId)
    if (controller) { controller.abort(); this.activeTasks.delete(taskId); return true }
    return false
  }

  cancelAll(): void {
    for (const [id, controller] of this.activeTasks) { controller.abort() }
    this.activeTasks.clear()
  }

  dispose(): void {
    this.cancelAll()
    this.bus.dispose?.()
  }
}
```

- [ ] **Step 4: 运行测试确认通过**

Run: `npx vitest run src/test/agent/DirectorAgent.test.ts`
Expected: PASS

- [ ] **Step 5: 提交**

```bash
git add src/main/agent/DirectorAgent.ts src/test/agent/DirectorAgent.test.ts
git commit -m "feat: add DirectorAgent replacing CoordinatorAgent"
```

---

## Chunk 4: Bootstrap 集成与数据库迁移

### Task 10: 数据库迁移（v3 → v4）

**Files:**
- Modify: `src/main/database/migrations.ts`
- Test: `src/test/database/migrations.test.ts`

- [ ] **Step 1: 创建测试文件**

```typescript
// src/test/database/migrations.test.ts
import { describe, it, expect } from 'vitest'
import Database from 'better-sqlite3'
import { runMigrations } from '@main/database/migrations'

describe('Database migrations v4', () => {
  it('should create agent_memories table', () => {
    const db = new Database(':memory:')
    runMigrations(db)
    const tables = db.prepare("SELECT name FROM sqlite_master WHERE type='table'").all() as { name: string }[]
    expect(tables.map(t => t.name)).toContain('agent_memories')
  })

  it('should add confidence column to memories table', () => {
    const db = new Database(':memory:')
    runMigrations(db)
    const columns = db.prepare('PRAGMA table_info(memories)').all() as { name: string }[]
    expect(columns.map(c => c.name)).toContain('confidence')
    expect(columns.map(c => c.name)).toContain('source')
  })

  it('should add parent_task_id to task_logs', () => {
    const db = new Database(':memory:')
    runMigrations(db)
    const columns = db.prepare('PRAGMA table_info(task_logs)').all() as { name: string }[]
    expect(columns.map(c => c.name)).toContain('parent_task_id')
    expect(columns.map(c => c.name)).toContain('agent_layer')
  })
})
```

- [ ] **Step 2: 运行测试确认失败**

Run: `npx vitest run src/test/database/migrations.test.ts`
Expected: FAIL（agent_memories 表不存在）

- [ ] **Step 3: 添加 v3→v4 迁移**

在 `src/main/database/migrations.ts` 的 `runMigrations` 函数中添加：

```typescript
function migrateV3ToV4(db: Database.Database): void {
  // memories 表增强
  db.exec(`ALTER TABLE memories ADD COLUMN confidence REAL DEFAULT 1.0`)
  db.exec(`ALTER TABLE memories ADD COLUMN source TEXT DEFAULT 'manual'`)
  db.exec(`ALTER TABLE memories ADD COLUMN expires_at DATETIME`)

  // Agent 记忆表
  db.exec(`
    CREATE TABLE IF NOT EXISTS agent_memories (
      id           INTEGER PRIMARY KEY AUTOINCREMENT,
      agent_name   TEXT NOT NULL,
      workspace_id TEXT NOT NULL,
      content      TEXT NOT NULL,
      category     TEXT,
      confidence   REAL DEFAULT 0.8,
      created_at   DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at   DATETIME DEFAULT CURRENT_TIMESTAMP
    )
  `)

  // task_logs 层级字段
  db.exec(`ALTER TABLE task_logs ADD COLUMN parent_task_id TEXT`)
  db.exec(`ALTER TABLE task_logs ADD COLUMN agent_layer TEXT`)
  db.exec(`ALTER TABLE task_logs ADD COLUMN plan_step_id TEXT`)

  // Skill 配置表
  db.exec(`
    CREATE TABLE IF NOT EXISTS skill_configs (
      id           INTEGER PRIMARY KEY AUTOINCREMENT,
      name         TEXT NOT NULL,
      enabled      INTEGER DEFAULT 1,
      workspace_id TEXT,
      config_json  TEXT,
      updated_at   DATETIME DEFAULT CURRENT_TIMESTAMP,
      UNIQUE(name, workspace_id)
    )
  `)
}
```

在 `runMigrations` 的版本检查中添加 `if (version < 4) { migrateV3ToV4(db) }`。

- [ ] **Step 4: 运行测试确认通过**

Run: `npx vitest run src/test/database/migrations.test.ts`
Expected: PASS

- [ ] **Step 5: 提交**

```bash
git add src/main/database/migrations.ts src/test/database/migrations.test.ts
git commit -m "feat: add v3→v4 database migration (agent_memories, skill_configs, task_logs hierarchy)"
```

---

### Task 11: 重写 bootstrap.ts 初始化逻辑

**Files:**
- Modify: `src/main/bootstrap.ts`
- Modify: `src/main/chat/ChatService.ts` (类型替换)
- Modify: `src/main/channel/SessionManager.ts` (类型替换)

- [ ] **Step 1: 修改 bootstrap.ts 中的 coordinatorFactory**

将现有的 `coordinatorFactory`（创建 CoordinatorAgent + 4 SubAgent）替换为创建 DirectorAgent + 4 Manager + 挂载 Worker 的逻辑：

```typescript
// src/main/bootstrap.ts 中替换 coordinatorFactory
import { DirectorAgent } from './agent/DirectorAgent'
import { ResearchManager } from './agent/builtin/managers/ResearchManager'
import { DevManager } from './agent/builtin/managers/DevManager'
import { ContentManager } from './agent/builtin/managers/ContentManager'
import { DataManager } from './agent/builtin/managers/DataManager'
import { CodingAgent } from './agent/builtin/CodingAgent'
import { ResearchAgent } from './agent/builtin/ResearchAgent'
import { FileAgent } from './agent/builtin/FileAgent'
import { SummaryAgent } from './agent/builtin/SummaryAgent'

const directorFactory = (userId: string) => {
  const bus = new AgentBus()
  const director = new DirectorAgent(userId, routerClient, executorClient, bus)
  director.setWorkerPool(workerPool)
  director.setToolRegistry(toolRegistry)

  // 创建经理
  const researchMgr = new ResearchManager(bus)
  const devMgr = new DevManager(bus)
  const contentMgr = new ContentManager(bus)
  const dataMgr = new DataManager(bus)

  // 创建员工并挂载到经理
  researchMgr.registerWorker(new ResearchAgent(bus))
  researchMgr.registerWorker(new SummaryAgent(bus))
  devMgr.registerWorker(new CodingAgent(bus))
  contentMgr.registerWorker(new FileAgent(bus))

  // 注册经理到总监
  director.registerManager(researchMgr)
  director.registerManager(devMgr)
  director.registerManager(contentMgr)
  director.registerManager(dataMgr)

  // 注册层级拓扑并刷新分类器
  director.registerHierarchy()
  director.refreshClassifier()

  return director
}
```

- [ ] **Step 2: 更新 ChatService.ts 类型**

```typescript
// src/main/chat/ChatService.ts
// 将 import type { CoordinatorAgent } 改为
import type { DirectorAgent } from '../agent/DirectorAgent'
// 将 CoordinatorFactory 类型改为
export type CoordinatorFactory = (userId: string) => DirectorAgent
```

接口不变（DirectorAgent 保持了 `handleMessage` 签名），只改类型引用。

- [ ] **Step 3: 更新 SessionManager.ts 类型**

```typescript
// src/main/channel/SessionManager.ts
// 同样将 CoordinatorAgent 类型引用改为 DirectorAgent
import type { DirectorAgent } from '../agent/DirectorAgent'
```

- [ ] **Step 4: 运行全量测试**

Run: `npx vitest run`
Expected: 所有测试通过

- [ ] **Step 5: 提交**

```bash
git add src/main/bootstrap.ts src/main/chat/ChatService.ts src/main/channel/SessionManager.ts
git commit -m "feat: integrate DirectorAgent into bootstrap, ChatService, SessionManager"
```

---

### Task 12: 端到端集成测试

**Files:**
- Create: `src/test/integration/hierarchy.test.ts`

- [ ] **Step 1: 创建集成测试**

```typescript
// src/test/integration/hierarchy.test.ts
import { describe, it, expect, vi } from 'vitest'
import { DirectorAgent } from '@main/agent/DirectorAgent'
import { ResearchManager } from '@main/agent/builtin/managers/ResearchManager'
import { DevManager } from '@main/agent/builtin/managers/DevManager'
import { AgentBus } from '@main/agent/AgentBus'
import { WorkerAgent } from '@main/agent/WorkerAgent'
import type { AgentContext } from '@main/agent/types'

describe('Multi-level Agent Hierarchy Integration', () => {
  it('should create full 3-layer hierarchy', () => {
    const bus = new AgentBus()
    const mockRouter = { chat: vi.fn() } as any
    const mockExecutor = { chat: vi.fn() } as any

    const director = new DirectorAgent('user1', mockRouter, mockExecutor, bus)

    const researchMgr = new ResearchManager(bus)
    const devMgr = new DevManager(bus)

    const searchWorker = new WorkerAgent(
      { name: 'search', description: '', systemPrompt: '', capabilities: [], tools: [] },
      bus, { managerName: 'research_mgr', allowedTools: ['http_request'] }
    )
    researchMgr.registerWorker(searchWorker)

    director.registerManager(researchMgr)
    director.registerManager(devMgr)
    director.registerHierarchy()

    // 验证层级
    expect(director.managers.size).toBe(2)
    expect(researchMgr.listWorkers()).toHaveLength(1)
    expect(bus.getRelation('research_mgr')?.superior).toBe('director')
    expect(bus.getRelation('search')?.superior).toBe('research_mgr')
    expect(bus.getRelation('research_mgr')?.peers).toContain('dev_mgr')
  })

  it('should propagate events through hierarchy', () => {
    const bus = new AgentBus()
    const handler = vi.fn()

    bus.registerHierarchy([
      { name: 'director', layer: 'director', subordinates: ['mgr'], peers: [] },
      { name: 'mgr', layer: 'manager', superior: 'director', subordinates: [], peers: [] },
    ])

    bus.onFromSuperior('mgr', handler)
    bus.emit({ type: 'task.assign' as any, source: 'director', target: 'mgr', taskId: 't1', data: {} })

    expect(handler).toHaveBeenCalledTimes(1)
  })
})
```

- [ ] **Step 2: 运行集成测试**

Run: `npx vitest run src/test/integration/hierarchy.test.ts`
Expected: PASS

- [ ] **Step 3: 运行全量测试确认一切正常**

Run: `npx vitest run`
Expected: 所有测试通过

- [ ] **Step 4: 提交**

```bash
git add src/test/integration/hierarchy.test.ts
git commit -m "test: add multi-level agent hierarchy integration tests"
```

---

## 审查勘误 — 实现时必读

以下是计划审查中发现的关键问题，实现时**必须按此修正**：

### E1: 测试文件路径全部错误

项目测试目录是 `tests/`（不是 `src/test/`），vitest include 模式为 `tests/**/*.test.ts`。所有测试文件路径替换如下：

| 计划中的路径 | 修正后路径 |
|-------------|-----------|
| `src/test/agent/BaseAgent.test.ts` | `tests/unit/agent/base-agent.test.ts` |
| `src/test/agent/WorkerAgent.test.ts` | `tests/unit/agent/worker-agent.test.ts` |
| `src/test/agent/AgentBus.hierarchy.test.ts` | `tests/unit/agent/agent-bus-hierarchy.test.ts` |
| `src/test/agent/ManagerAgent.test.ts` | `tests/unit/agent/manager-agent.test.ts` |
| `src/test/agent/managers/managers.test.ts` | `tests/unit/agent/managers.test.ts` |
| `src/test/agent/TaskPlanner.test.ts` | `tests/unit/agent/task-planner.test.ts` |
| `src/test/agent/PlanExecutor.test.ts` | `tests/unit/agent/plan-executor.test.ts` |
| `src/test/agent/DirectorAgent.test.ts` | `tests/unit/agent/director-agent.test.ts` |
| `src/test/database/migrations.test.ts` | `tests/unit/database/migrations-v4.test.ts` |
| `src/test/integration/hierarchy.test.ts` | `tests/integration/hierarchy.test.ts` |

运行命令也相应改为如 `npx vitest run tests/unit/agent/base-agent.test.ts`。

### E2: AgentConfig 必选字段

`AgentConfig` 中 `execution: 'main' | 'worker'` 是必选字段。所有创建 AgentConfig 的测试代码中必须包含 `execution: 'main'`（除非是 WorkerAgent 使用 `'worker'`）。

### E3: TokenUsage 接口

`TokenUsage` 接口只有 `promptTokens` 和 `completionTokens` 两个字段，**没有** `totalTokens`。测试中返回 `usage` 时删除 `totalTokens` 字段。

### E4: resolveTools 步骤顺序

Task 2 中，必须**先执行 Step 4**（修改 BaseAgent 将 `resolveTools` 从 `private` 改为 `protected`），**再执行 Step 3**（WorkerAgent 覆写 `resolveTools`）。此外 `ToolDefinition` 结构为 `{ type: 'function', function: { name, ... } }`，过滤时使用 `t.function.name` 而非 `t.name`。

### E5: AgentRegistry 类型更新

Task 3 迁移现有 Agent 时，`AgentRegistry.ts` 中所有 `SubAgent` 类型引用需同步改为 `BaseAgent`。将此作为 Task 3 的额外步骤：

```typescript
// src/main/agent/AgentRegistry.ts
// 将 import { SubAgent } 改为
import { BaseAgent } from './BaseAgent'
// 将所有 SubAgent 类型替换为 BaseAgent
```

### E6: FileAgent 归属

计划中 `FileAgent` 映射到 `content_mgr`，但 FileAgent 是通用文件操作工具，更合适暂时挂在 `dev_mgr` 下。实现时按此调整。

### E7: AgentBus emit 兼容性

现有 `AgentEvent` 有必选字段 `agentName` 和 `timestamp`。新增的 `source`/`target` 字段设为可选。测试代码中调用 `bus.emit()` 时必须包含所有必选字段。

此外 `bus.on('*', handler)` 不会触发，因为 emit 发出的是具体事件类型。定向订阅实现应改为：**在 emit 方法中增加 `this.emitter.emit('*', event)` 调用**，使所有事件都触发 `'*'` 监听器。

### E8: AgentEventType 扩展

在 `types.ts` 中将 `AgentEventType` 联合类型扩展，加入新事件：

```typescript
export type AgentEventType =
  | 'task.started' | 'task.progress' | 'task.completed' | 'task.failed' | 'task.cancelled'
  | 'collaboration.request' | 'collaboration.response'
  // 新增
  | 'task.assign' | 'task.report'
  | 'collab.request' | 'collab.data' | 'collab.response'
  | 'broadcast.context' | 'broadcast.cancel'
```

这样代码中不需要 `as any` 类型断言。

### E9: LLMClient.chat 调用签名

`LLMClient.chat` 接收 `LLMRequest` 对象而非消息数组。TaskPlanner 中调用应改为：

```typescript
const response = await this.llmClient.chat({
  messages: [
    { role: 'system', content: prompt },
    { role: 'user', content: userRequest },
  ],
})
```

测试 mock 返回值需包含 `LLMResponse` 的所有必选字段（`content`, `usage`, `model`, `finishReason`）。

### E10: 数据库迁移补充

`migrateV3ToV4` 中需要：
1. 用 `db.transaction(() => {...})()` 包装所有语句
2. 末尾加 `db.prepare('UPDATE schema_version SET version = 4').run()`
3. 同时修改 `src/main/database/schema.ts` 中的 `SCHEMA_VERSION` 常量为 4

### E11: DataManager 无 Worker 降级

Phase 1 中 DataManager 没有下属 Worker。在 ManagerAgent 基类中增加降级逻辑：当没有可用 Worker 时，Manager 自身执行任务（复用 BaseAgent.run 方法）。

### E12: DirectorAgent.handleMessage 需保留 single_agent 分支

现有 CoordinatorAgent 有 quick_answer / single_agent / multi_agent 三个分支。DirectorAgent 应保留 single_agent 分支（简单任务直接分配给单个经理，不走 TaskPlanner），避免所有请求都产生额外的 LLM 计划调用。

### E13: requestCollaboration 监听器清理

`ManagerAgent.requestCollaboration` 在 resolve/reject 后必须调用 `bus.off` 移除监听器，防止内存泄漏。

### E14: 清理旧代码

计划完成后，添加一个清理步骤：
- `TaskDispatcher.ts` 和 `TaskCollector.ts` 标记为 `@deprecated`
- `CoordinatorAgent.ts` 标记为 `@deprecated`，添加注释指向 `DirectorAgent`
