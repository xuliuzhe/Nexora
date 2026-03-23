# 多层级 Agent 协作系统设计

> 日期：2026-03-23
> 状态：待实现
> 项目：Nexora（灵枢）

## 1. 概述

### 1.1 目标

在 Nexora 中实现三层 Agent 协作架构（总监 → 经理 → 员工），模拟公司团队协作模式。同时从 DeerFlow 完整移植 Skills 系统，增强 Memory 系统。

### 1.2 需求总结

- **三层层级制**：DirectorAgent → ManagerAgent × 4 → WorkerAgent × 8
- **协作层级制**：经理之间可直接交换信息，但任务分配权在总监
- **Skills 系统**：完整移植 DeerFlow 的 Markdown Skills，按需加载到 Agent 上下文
- **Memory 增强**：自动事实提取、Agent 级记忆、记忆注入 prompt

### 1.3 设计方案

选定 **方案 A：树形指挥链** — 基于现有 CoordinatorAgent 扩展，引入 ManagerAgent 中间层，改动最小且概念直觉。

### 1.4 架构总览图

```
┌──────────────────────────────────────────────────────────────────────┐
│  LAYER 1 — 总监层                                                    │
│                                                                      │
│                        ┌──────────────┐                              │
│                        │ 👔 Director  │                              │
│                        │  Agent       │                              │
│                        │              │                              │
│                        │ • 意图分类    │                              │
│                        │ • 任务规划    │                              │
│                        │ • 分配监控    │                              │
│                        │ • 结果汇总    │                              │
│                        └──────┬───────┘                              │
│                               │                                      │
├───────────────────────────────┼──────────────────────────────────────┤
│  LAYER 2 — 经理层             │  task.assign ↓  task.report ↑        │
│                               │                                      │
│    ┌──────────────┐  ┌───────┴──────┐  ┌──────────────┐  ┌────────────────┐
│    │ 🔬 Research  │  │ 💻 Dev      │  │ 📝 Content  │  │ 📊 Data       │
│    │  Manager     │  │  Manager    │  │  Manager     │  │  Manager      │
│    │              │  │             │  │              │  │               │
│    │ Skills:      │  │ Skills:     │  │ Skills:      │  │ Skills:       │
│    │  research    │  │  coding     │  │  writing     │  │  data-analysis│
│    │  report-gen  │  │  testing    │  │  slide-create│  │  visualization│
│    └──────┬───────┘  └──────┬──────┘  └──────┬───────┘  └───────┬───────┘
│           │   ↔ 横向协作 ↔  │   ↔ 横向协作 ↔  │   ↔ 横向协作 ↔   │
├───────────┼─────────────────┼─────────────────┼──────────────────┼───────┤
│  LAYER 3  │  — 员工层       │                 │                  │       │
│           │                 │                 │                  │       │
│     ┌─────┴─────┐    ┌─────┴─────┐    ┌─────┴──────┐    ┌─────┴──────┐
│     │🔍Search   │    │⌨️Coding   │    │✍️Writer    │    │⚙️ETL      │
│     │  Agent    │    │  Agent    │    │  Agent     │    │  Agent     │
│     │Http,Web   │    │File,Cmd   │    │File        │    │Cmd,File    │
│     ├───────────┤    ├───────────┤    ├────────────┤    ├────────────┤
│     │📈Analyst  │    │🧪Test     │    │🎨Design    │    │📉Viz       │
│     │  Agent    │    │  Agent    │    │  Agent     │    │  Agent     │
│     │File(R)    │    │Cmd,File(R)│    │File,Http   │    │Cmd,File    │
│     └───────────┘    └───────────┘    └────────────┘    └────────────┘
│                                                                      │
└──────────────────────────────────────────────────────────────────────┘

通信通道：
  ↕ 纵向指令链：task.assign(↓), task.report(↑), task.error(↑)
  ↔ 横向协作：collab.request, collab.data, collab.response
  📢 广播：broadcast.context, broadcast.cancel
```

---

## 2. 三层架构与角色职责

### 2.1 类继承结构与现有代码的关系

**BaseAgent 由现有 SubAgent 重命名而来**。SubAgent 当前承载的核心执行逻辑（LLM 循环调用、工具执行、消息构建）保留在 BaseAgent 中。现有 SubAgent 类标记为 deprecated 并转为 BaseAgent 的 type alias，确保渐进迁移。

**DirectorAgent 完全替代 CoordinatorAgent**。CoordinatorAgent 当前的职责拆分如下：
- IntentClassifier → 保留在 DirectorAgent 中
- TaskDispatcher → 被 TaskPlanner 替代（功能升级：从单层分派到多步计划）
- TaskCollector → 被 PlanExecutor 的结果汇总逻辑替代
- ConcurrencyLimiter → 保留在 DirectorAgent 中，经理层也各有一个
- WorkerPool 管理 → 保留在 DirectorAgent 中
- `handleMessage` 签名 → DirectorAgent 保持相同的公开接口，下游消费者（ChatService、SessionManager）无需修改
- activeTasks 取消 → 保留

```
BaseAgent（由 SubAgent 重命名，保留 LLM 循环 + 工具执行逻辑）
  ├─ name, config, skills[], tools[]
  ├─ execute(task, context): AgentTaskResult
  ├─ executeLLMLoop(messages, tools): 现有 SubAgent 的核心 LLM 循环
  └─ getSystemPrompt(): string

├── DirectorAgent extends BaseAgent（替代 CoordinatorAgent）
│     ├─ managers: Map<string, ManagerAgent>
│     ├─ planner: TaskPlanner（替代 TaskDispatcher）
│     ├─ planExecutor: PlanExecutor（替代 TaskCollector）
│     ├─ classifier: IntentClassifier（保留）
│     ├─ limiter: ConcurrencyLimiter（保留）
│     ├─ workerPool: WorkerPool（保留）
│     ├─ handleMessage(msg, ctx): 保持与 CoordinatorAgent 相同签名
│     └─ executeWithPlan(task): 拆解 → 分配 → 监控 → 汇总

├── ManagerAgent extends BaseAgent
│     ├─ workers: Map<string, WorkerAgent>
│     ├─ director: DirectorAgent（上级引用）
│     ├─ limiter: ConcurrencyLimiter（管理下属并发）
│     ├─ delegateToWorker(subTask, worker)
│     └─ requestCollaboration(peer, request)

└── WorkerAgent extends BaseAgent
      ├─ manager: ManagerAgent（上级引用）
      ├─ allowedTools: string[]
      └─ execute(): 调用 LLM + Tools 完成具体工作
```

**迁移策略**：增量迁移，非大爆炸替换。
1. 先创建 BaseAgent（从 SubAgent 提取），SubAgent 变为 BaseAgent 的 alias
2. 创建 DirectorAgent，内部先代理到 CoordinatorAgent 的现有逻辑
3. 逐步将 CoordinatorAgent 的职责迁移到 DirectorAgent
4. 现有 4 个 SubAgent（Coding、Research、File、Summary）先改造为 WorkerAgent
5. 新增 4 个 Manager，将现有 Worker 挂载到对应 Manager 下
6. 最后删除 CoordinatorAgent 和 SubAgent（保留 deprecated alias 一个版本）

### 2.2 Layer 1 — DirectorAgent（总监层）

**替代**：现有 CoordinatorAgent。保持 `handleMessage(msg, ctx)` 公开接口不变，下游消费者（`ChatService`、`SessionManager`、`bootstrap.ts` 中的 `coordinatorFactory`）仅需将类型从 CoordinatorAgent 改为 DirectorAgent。

**职责**：
- 理解用户意图（IntentClassifier）
- 制定执行计划（TaskPlanner 将复杂任务拆解为子任务树）
- 分配给经理（根据计划将子任务分配给对应的 ManagerAgent）
- 监控进度（通过 AgentBus 监听各经理的进度汇报）
- 汇总结果（合并各经理的产出，生成最终交付物）
- 异常处理（经理失败时决定重试、换人或降级）

**不做的事**：不直接执行具体工作，不跳过经理直接指挥员工。

### 2.3 Layer 2 — ManagerAgent（经理层）× 4

| 经理 | 职责 | 下属员工 | Skills |
|------|------|---------|--------|
| ResearchManager | 信息搜集、竞品分析、报告生成 | SearchAgent, AnalystAgent | research, report-generation |
| DevManager | 需求分析、代码开发、测试部署 | CodingAgent, TestAgent | coding, testing |
| ContentManager | 文档撰写、文案创作、演示制作 | WriterAgent, DesignAgent | writing, slide-creation |
| DataManager | 数据处理、分析建模、可视化 | ETLAgent, VizAgent | data-analysis, visualization |

**经理的共同能力**：
- 接收总监分配的子任务，拆解为更细粒度的工作项
- 分配工作项给下属员工，监控进度
- 汇总员工产出，向总监汇报
- 通过 AgentBus 向其他经理发起协作请求

### 2.4 Layer 3 — WorkerAgent（员工层）× 8

员工是叶子节点，只负责执行具体工作，不能委派任务给其他人。每个员工有明确的工具权限。

| 员工 | 上级 | 可用工具 |
|------|------|---------|
| SearchAgent | ResearchManager | HttpRequest, WebSearch |
| AnalystAgent | ResearchManager | FileOperation (read) |
| CodingAgent | DevManager | FileOperation, RunCommand |
| TestAgent | DevManager | RunCommand, FileOperation (read) |
| WriterAgent | ContentManager | FileOperation |
| DesignAgent | ContentManager | FileOperation, HttpRequest |
| ETLAgent | DataManager | RunCommand, FileOperation |
| VizAgent | DataManager | RunCommand, FileOperation |

---

## 3. Agent 间通信与协作机制

### 3.1 三种通信通道

**① 纵向指令链 ↕**（Director ↔ Manager ↔ Worker）
- 任务下达（上→下）
- 进度汇报（下→上）
- 结果提交（下→上）
- 异常上报（下→上）
- 事件：`task.assign`, `task.progress`, `task.complete`, `task.error`

**② 横向协作通道 ↔**（Manager ↔ Manager）
- 请求协作（A→B）
- 共享数据（A→B）
- 协作响应（B→A）
- 事件：`collab.request`, `collab.data`, `collab.response`

**③ 广播通道 📢**（Director → All）
- 全局上下文更新
- 优先级调整
- 任务取消
- 事件：`broadcast.context`, `broadcast.cancel`

### 3.2 AgentBus 扩展

在现有 AgentBus（EventEmitter）上新增**层级拓扑注册**和**定向订阅**：

```typescript
// AgentBus 新增层级拓扑管理
interface AgentRelation {
  name: string
  layer: 'director' | 'manager' | 'worker'
  superior?: string    // 上级 Agent name
  subordinates: string[] // 下级 Agent names
  peers: string[]      // 同级 Agent names
}

class AgentBus {
  // 现有能力保留...

  // 新增：层级拓扑注册（bootstrap 阶段由 DirectorAgent 调用）
  registerHierarchy(relations: AgentRelation[]): void

  // 新增：定向订阅（内部通过 relations 查表过滤消息来源）
  onFromSuperior(agentName: string, handler: EventHandler): void
  onFromSubordinate(agentName: string, handler: EventHandler): void
  onFromPeer(agentName: string, handler: EventHandler): void
  broadcast(event: string, data: any): void
}

// 注册时机：bootstrap.ts 中创建 DirectorAgent 后
bus.registerHierarchy([
  { name: 'director', layer: 'director', subordinates: ['research_mgr', 'dev_mgr', 'content_mgr', 'data_mgr'], peers: [] },
  { name: 'research_mgr', layer: 'manager', superior: 'director', subordinates: ['search_agent', 'analyst_agent'], peers: ['dev_mgr', 'content_mgr', 'data_mgr'] },
  // ...其余 Agent
])

// 新增事件类型
type AgentBusEvent =
  | 'task.assign'       // 上级→下级：分配任务
  | 'task.report'       // 下级→上级：进度/结果汇报
  | 'collab.request'    // 经理→经理：请求协作
  | 'collab.data'       // 经理→经理：共享中间数据
  | 'collab.response'   // 经理→经理：协作结果
  | 'broadcast.context' // 总监→全体：上下文更新
  | 'broadcast.cancel'  // 总监→全体：取消任务
```

### 3.3 横向协作流程

经理之间的协作不需要经过总监审批，但总监能监听到协作事件。

**协作防护机制**：
- **最大协作链长度**：单次任务内经理间协作最多 3 次（A→B→C，防止循环）
- **协作超时**：单次协作请求超时 2 分钟
- **防循环**：协作请求携带 `originManager` 字段，收到来自自己发起链的请求时拒绝

```
ResearchMgr ──collab.request──▶ DataMgr
  { from: "research_mgr", to: "data_mgr", type: "analyze",
    payload: { data: [...], prompt: "分析趋势" } }

DataMgr 收到请求 → 分配给 ETLAgent 处理

DataMgr ──collab.response──▶ ResearchMgr
  { from: "data_mgr", result: { charts: [...], insights: [...] } }

Director 旁听到 collab.request/response，记录协作日志，不干预
```

### 3.4 并发控制

- **串行**（有依赖）：子任务2 依赖子任务1 的结果时，Director 按顺序分配
- **并行**（无依赖）：多个子任务独立时，Director 同时分配给不同经理
- **限流**：复用现有 ConcurrencyLimiter（默认 3 并发），经理级别也有自己的限流器

---

## 4. Skills 系统（从 DeerFlow 移植）

### 4.1 目录结构

```
nexora/
  skills/
    builtin/                  # 内置 Skills（随项目发布）
      research/
        SKILL.md
        resources/
      report-generation/
        SKILL.md
      coding/
        SKILL.md
      data-analysis/
        SKILL.md
      writing/
        SKILL.md
      slide-creation/
        SKILL.md
      testing/
        SKILL.md
      visualization/
        SKILL.md
    custom/                   # 用户自定义 Skills
      my-custom-skill/
        SKILL.md
```

### 4.2 SKILL.md 格式

```yaml
---
name: Research & Analysis
description: 深度信息搜集、竞品分析和研究报告生成
version: 1.0.0
author: Nexora Team
allowed-tools:
  - HttpRequest
  - FileOperation
allowed-agents:             # 新增：哪些 Agent 可以使用
  - research_mgr
  - search_agent
  - analyst_agent
tags: [research, analysis, report]
---
# Research & Analysis Skill

## 工作流程
1. 明确研究目标和范围
2. 多源信息搜集（网页、文档、API）
3. 信息交叉验证和去重
4. 深度分析和洞察提取
5. 生成结构化研究报告

## 最佳实践
- 至少使用 3 个不同来源交叉验证
- 区分事实和观点
...
```

### 4.3 SkillLoader

```typescript
interface Skill {
  name: string
  description: string
  version: string
  author?: string
  allowedTools: string[]
  allowedAgents: string[]  // 哪些 Agent 能用
  tags: string[]
  content: string          // Markdown 正文
  skillDir: string
  category: 'builtin' | 'custom'
  enabled: boolean
}

class SkillLoader {
  loadAll(skillsPath): Skill[]           // 扫描目录加载所有
  loadForAgent(agentName): Skill[]       // 按 Agent 过滤
  getEnabled(): Skill[]                  // 只返回已启用的
  parseSkillFile(path): Skill            // 解析单个 SKILL.md
  setEnabled(name, enabled): void        // 启用/禁用
}
```

### 4.4 按需注入机制

Agent 构建 system prompt 时，只加载该 Agent 被授权使用且已启用的 Skills：

```
System Prompt 构建顺序：
1. 基础 prompt（角色、职责、下属列表）
2. + Skills 内容（loadForAgent 过滤后的 Markdown）
3. + Agent 记忆（工作记忆）
4. + 用户记忆（过滤相关的事实）
```

注入预算：Skills 和记忆**各自独立**计算预算。

| 注入内容 | 预算上限 | 截断策略 |
|----------|---------|---------|
| Skills 内容 | 1500 tokens | 按 Skill 优先级截断，保留最相关的完整 Skill，不截断单个 Skill 到一半 |
| Agent 记忆 | 500 tokens | 按时间新旧截断 |
| 用户记忆 | 500 tokens | 按置信度从高到低截断 |
| **总计** | **最多 2500 tokens** | — |

### 4.5 持久化

启用状态存 SQLite（复用已有 DB 层），支持 workspace 隔离：

```sql
CREATE TABLE skill_configs (
  id           INTEGER PRIMARY KEY,
  name         TEXT NOT NULL UNIQUE,
  enabled      BOOLEAN DEFAULT 1,
  workspace_id TEXT,                -- NULL = 全局
  config_json  TEXT,                -- 自定义参数
  updated_at   DATETIME DEFAULT CURRENT_TIMESTAMP
);
```

### 4.6 IPC 管理接口

```typescript
// 新增 IPC 通道
SKILL_LIST         // 列出所有 Skills
SKILL_GET          // 获取单个 Skill 详情（含 Markdown 内容）
SKILL_TOGGLE       // 启用/禁用
SKILL_INSTALL      // 安装自定义 Skill（从 .zip 或目录）
SKILL_UNINSTALL    // 卸载自定义 Skill
```

前端：Settings → Skills 管理标签页。

---

## 5. Memory 系统增强

### 5.1 三层记忆架构

```
┌─────────────────────────────────────────┐
│ Layer 1: ShortTermMemory（对话级，内存） │
│ • 当前对话的最近消息                     │
│ • 自动摘要压缩（超过阈值时触发 LLM 摘要）│
│ • 生命周期 = 单次对话                    │
├─────────────────────────────────────────┤
│ Layer 2: AgentMemory（Agent级，SQLite）  │
│ • 每个 Agent 独立的工作记忆              │
│ • 经理记住下属的擅长领域和历史表现        │
│ • 总监记住经理间的协作模式               │
│ • 生命周期 = 跨对话持久                  │
├─────────────────────────────────────────┤
│ Layer 3: LongTermMemory（用户级，SQLite）│
│ • 用户偏好、知识背景、工作习惯            │
│ • 自动事实提取（借鉴 DeerFlow）          │
│ • 置信度评分 + 最大条数限制              │
│ • 生命周期 = 永久（直到用户删除）        │
└─────────────────────────────────────────┘
```

### 5.2 自动事实提取

借鉴 DeerFlow 的 MemoryUpdater 设计：

```
对话消息 ──队列──▶ MemoryUpdateQueue ──去抖(30s)──▶ MemoryExtractor
```

- **触发时机**：对话结束或消息积累到阈值
- **执行方式**：后台异步，不阻塞用户交互
- **提取模型**：使用 Router LLM（便宜模型）
- **提取内容**：content, category (preference|knowledge|context|behavior|goal), confidence (0.0-1.0)
- **过滤规则**：只保留 confidence >= 0.7 的事实，上限 100 条，超出时淘汰低置信度的

### 5.3 记忆注入

Agent 执行时自动注入相关记忆到 system prompt：

```
System Prompt:
  1. 基础 prompt
  2. + Skills 内容
  3. + Agent 记忆
  4. + 用户记忆（过滤相关的）
```

注入预算：最多 2500 tokens（Skills 1500 + Agent 记忆 500 + 用户记忆 500，各自独立计算，均可配置）。优先级：Agent 记忆 > 高置信度用户记忆 > 低置信度。

### 5.4 数据库 Schema 变更

```sql
-- 现有 memories 表增加字段
ALTER TABLE memories ADD COLUMN confidence REAL DEFAULT 1.0;
ALTER TABLE memories ADD COLUMN source TEXT;        -- 'manual'|'extracted'
ALTER TABLE memories ADD COLUMN expires_at DATETIME;

-- 新增 agent_memories 表
CREATE TABLE agent_memories (
  id           INTEGER PRIMARY KEY,
  agent_name   TEXT NOT NULL,
  workspace_id TEXT NOT NULL,
  content      TEXT NOT NULL,
  category     TEXT,           -- 'peer_pattern'|'subordinate'|'skill'
  confidence   REAL DEFAULT 0.8,
  created_at   DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_at   DATETIME DEFAULT CURRENT_TIMESTAMP
);
```

---

## 6. TaskPlanner 执行引擎

### 6.1 TaskPlanner 接口

TaskPlanner **替代现有 TaskDispatcher**。TaskDispatcher 当前使用 LLM 做单层任务拆分和分配，TaskPlanner 将其升级为多步计划生成。现有 TaskCollector 的结果汇总逻辑被合并到 PlanExecutor 中。

```typescript
class TaskPlanner {
  constructor(
    private llmClient: LLMClient,  // Router LLM（便宜模型）
    private managers: Map<string, ManagerAgent>
  ) {}

  /**
   * 使用 LLM 将用户请求拆解为可执行的任务计划。
   * LLM 会收到：可用经理列表（含各经理职责描述）+ 用户请求。
   * 返回结构化的 TaskPlan（JSON mode）。
   */
  async createPlan(
    userRequest: string,
    context: AgentContext
  ): Promise<TaskPlan>

  /**
   * 当某步骤失败时，重新规划剩余步骤。
   * 传入已完成步骤的结果和失败信息，LLM 生成新的计划。
   */
  async replan(
    originalPlan: TaskPlan,
    completedResults: Map<string, StepResult>,
    failedStep: TaskStep,
    failureReason: string
  ): Promise<TaskPlan>
}

interface TaskPlan {
  goal: string           // 最终目标
  steps: TaskStep[]      // 执行步骤
}

interface TaskStep {
  id: string
  description: string
  assignTo: string            // 经理名称
  dependsOn: string[]         // 依赖的步骤 ID
  priority: 'high' | 'medium' | 'low'
  expectedOutput: string      // 期望产出描述
}
```

### 6.2 PlanExecutor 调度逻辑

PlanExecutor 是 DirectorAgent 的内嵌组件，负责按依赖关系调度任务步骤的执行。它**替代现有 CoordinatorAgent 的 `executeTasksTopological` 方法**，将其从单层拓扑排序升级为多层任务树调度。

```typescript
interface StepResult {
  stepId: string
  status: 'completed' | 'failed'
  output: string
  agentName: string
  durationMs: number
  tokenUsage: { prompt: number; completion: number }
}

interface PlanResult {
  goal: string
  status: 'completed' | 'partial' | 'failed'
  stepResults: StepResult[]
  totalDurationMs: number
  totalTokenUsage: { prompt: number; completion: number }
}

class PlanExecutor {
  constructor(
    private director: DirectorAgent,
    private bus: AgentBus
  ) {}

  async execute(plan: TaskPlan): Promise<PlanResult> {
    const results = new Map<string, StepResult>()
    const pending = new Set(plan.steps.map(s => s.id))

    while (pending.size > 0) {
      // 1. 找出所有依赖已满足的步骤
      const ready = plan.steps.filter(s =>
        pending.has(s.id) &&
        s.dependsOn.every(dep => results.has(dep))
      )

      if (ready.length === 0 && pending.size > 0) {
        // 死锁检测：有待执行步骤但没有可执行的
        break
      }

      // 2. 并行分配给对应经理
      const executions = ready.map(step =>
        this.assignToManager(step, results)
      )
      const stepResults = await Promise.allSettled(executions)

      // 3. 处理结果
      for (let i = 0; i < ready.length; i++) {
        const step = ready[i]
        const result = stepResults[i]

        if (result.status === 'fulfilled') {
          results.set(step.id, result.value)
          pending.delete(step.id)
        } else {
          // 步骤失败 → 触发容错（Section 7）
          const recovery = await this.handleStepFailure(
            plan, step, result.reason, results
          )
          if (recovery === 'replan') {
            // TaskPlanner.replan() 生成新计划，重新开始
            return this.execute(
              await this.director.planner.replan(plan, results, step, result.reason)
            )
          }
          // skip: 标记失败，继续后续步骤
          results.set(step.id, { stepId: step.id, status: 'failed', ... })
          pending.delete(step.id)
        }
      }
    }

    // 4. 汇总结果
    return this.aggregateResults(plan, results)
  }
}
```

---

## 7. 错误处理与容错

### 7.1 三层容错机制

**Worker 层容错**：
- 自动重试：LLM 调用失败最多重试 2 次
- 超时保护：单次执行上限 5 分钟
- 上报经理：重试失败后上报 manager

**Manager 层容错**：
- 换人重试：Worker A 失败，尝试 Worker B
- 降级处理：用自己（经理）直接执行
- 上报总监：无法恢复时上报 director

**Director 层容错**：
- 重新规划：调整 plan，绕过失败步骤
- 换经理：将任务转给其他经理
- 通知用户：无法自动恢复时，告知用户并请求指导

### 7.2 错误冒泡流程

```
Worker 失败 → 重试 2 次 → Manager 处理 → 换人/降级 → Director 处理 → 重新规划 → 通知用户
```

---

## 8. 监控与日志

### 8.1 数据库增强

复用现有 `task_logs` 表，增加层级信息：

```sql
ALTER TABLE task_logs ADD COLUMN parent_task_id TEXT;  -- 父任务 ID（形成任务树）
ALTER TABLE task_logs ADD COLUMN agent_layer TEXT;      -- 'director'|'manager'|'worker'
ALTER TABLE task_logs ADD COLUMN plan_step_id TEXT;     -- 对应 TaskPlan 中的步骤 ID
```

### 8.2 Agent 架构可视化页面（前端）

在 Nexora 前端新增 **Agent Topology** 页面（路由 `/agent-topology`），以交互式架构图实时展示 Agent 层级和运行状态。

**页面结构**：

```
┌─────────────────────────────────────────────────┐
│  Agent Topology                          [刷新]  │
├─────────────────────────────────────────────────┤
│                                                  │
│  ┌─ Layer 1 ───────────────────────────────────┐│
│  │         [👔 DirectorAgent]                  ││
│  │          status: idle | planning | monitoring││
│  └─────────────────┬───────────────────────────┘│
│                    │                             │
│  ┌─ Layer 2 ───────┼───────────────────────────┐│
│  │  [🔬Research] [💻Dev] [📝Content] [📊Data] ││
│  │  各经理实时状态 + 横向协作连线               ││
│  └──┬──────────┬──────────┬──────────┬─────────┘│
│     │          │          │          │           │
│  ┌─ Layer 3 ──┼──────────┼──────────┼──────────┐│
│  │  各部门员工卡片，按经理分组                   ││
│  │  显示当前任务 + 工具调用 + 耗时               ││
│  └──────────────────────────────────────────────┘│
│                                                  │
│  ┌─ 详情面板（点击 Agent 展开）─────────────────┐│
│  │  名称 / 层级 / 职责 / Skills / 工具          ││
│  │  当前任务 / 历史任务 / Token 消耗统计         ││
│  │  上下级关系 / 协作记录                        ││
│  └──────────────────────────────────────────────┘│
└─────────────────────────────────────────────────┘
```

**核心组件**：

| 组件 | 文件 | 说明 |
|------|------|------|
| AgentTopologyPage | `src/renderer/pages/AgentTopology/index.tsx` | 页面容器，布局三层 |
| AgentNode | `src/renderer/pages/AgentTopology/AgentNode.tsx` | 单个 Agent 卡片，显示状态指示灯 |
| LayerGroup | `src/renderer/pages/AgentTopology/LayerGroup.tsx` | 层级分组容器 |
| ConnectionLines | `src/renderer/pages/AgentTopology/ConnectionLines.tsx` | 层级间连线和横向协作连线（SVG） |
| AgentDetailPanel | `src/renderer/pages/AgentTopology/AgentDetailPanel.tsx` | 右侧/底部详情面板 |

**Agent 状态指示**：

| 状态 | 颜色 | 含义 |
|------|------|------|
| idle | 灰色 | 空闲，无任务 |
| working | 绿色脉冲 | 正在执行任务 |
| waiting | 黄色 | 等待依赖步骤完成 |
| collaborating | 紫色 | 正在与其他经理协作 |
| error | 红色 | 执行失败 |

**数据来源**：通过 IPC 事件实时推送。AgentBus 上的所有事件（task.assign, task.report, collab.request 等）通过 Bridge 转发到渲染进程。

```typescript
// 新增 IPC 通道
AGENT_TOPOLOGY_STATE    // 获取当前所有 Agent 的状态快照
AGENT_TOPOLOGY_DETAIL   // 获取单个 Agent 的详情（含历史任务、token 统计）

// 新增 IPC 事件（实时推送）
EVENT_AGENT_STATUS_CHANGE  // Agent 状态变化
EVENT_TASK_FLOW_UPDATE     // 任务在层级间流转
EVENT_COLLAB_UPDATE        // 经理间协作事件
```

### 8.3 TaskLogs 页面增强

现有 TaskLogs 页面增加：
- 树形展示：总监任务 → 经理子任务 → 员工工作项
- 实时状态：进行中 / 成功 / 失败 / 重试中
- 耗时统计：每层执行时长、token 消耗

---

## 9. 文件结构变更

### 9.1 新增文件（约 27 个）

```
src/main/
  agent/
    BaseAgent.ts              # 抽象基类
    DirectorAgent.ts          # 总监
    ManagerAgent.ts           # 经理抽象基类
    WorkerAgent.ts            # 员工基类
    TaskPlanner.ts            # 任务规划器
    PlanExecutor.ts           # 计划执行器
    builtin/
      managers/
        ResearchManager.ts
        DevManager.ts
        ContentManager.ts
        DataManager.ts
      workers/
        SearchAgent.ts
        AnalystAgent.ts
        CodingAgent.ts        # 现有改造
        TestAgent.ts
        WriterAgent.ts
        DesignAgent.ts
        ETLAgent.ts
        VizAgent.ts
  skill/
    SkillLoader.ts
    SkillTypes.ts
    SkillRepository.ts
  memory/
    MemoryExtractor.ts        # 自动事实提取
    MemoryUpdateQueue.ts      # 去抖队列
    AgentMemory.ts            # Agent 级记忆

src/renderer/pages/AgentTopology/  # Agent 架构可视化页面
  index.tsx                   # 页面容器
  AgentNode.tsx               # Agent 卡片组件
  LayerGroup.tsx              # 层级分组容器
  ConnectionLines.tsx         # SVG 连线
  AgentDetailPanel.tsx        # 详情面板

skills/                       # 项目根新增目录
  builtin/                    # 8 个内置 Skills
  custom/                     # 用户自定义
```

### 9.2 修改文件（约 11 个）

- `src/main/agent/AgentBus.ts` — 增加层级拓扑注册和定向订阅
- `src/main/agent/AgentRegistry.ts` — 支持层级注册
- `src/main/agent/IntentClassifier.ts` — 适配经理层级
- `src/main/bootstrap.ts` — 重写 Agent 初始化（CoordinatorAgent → DirectorAgent + 4 Manager + 8 Worker 树）
- `src/main/chat/ChatService.ts` — 将 CoordinatorAgent 类型改为 DirectorAgent
- `src/main/channel/SessionManager.ts` — 将 CoordinatorAgent 类型改为 DirectorAgent
- `src/main/memory/LongTermMemory.ts` — 增加置信度字段
- `src/main/memory/ShortTermMemory.ts` — 增加摘要压缩
- `src/main/memory/MemoryRetriever.ts` — 整合三层记忆
- `src/main/database/migrations.ts` — 新增表和字段
- `src/shared/ipcChannels.ts` — 新增 Skill IPC 通道

---

## 10. 实现优先级

建议分阶段实现：

**Phase 1 — 基础层级**（核心）
- BaseAgent（从 SubAgent 重构）、DirectorAgent、ManagerAgent、WorkerAgent 类
- AgentBus 层级通信扩展（含拓扑注册）
- TaskPlanner + PlanExecutor
- 数据库迁移
- 迁移现有 4 个 SubAgent（Coding、Research、File、Summary）为 WorkerAgent
- 新增 4 个 ManagerAgent，挂载现有 Worker
- 注意：新增的 4 个 WorkerAgent（TestAgent、DesignAgent、ETLAgent、VizAgent）延到 Phase 4

**WorkerPool 集成说明**：WorkerAgent 默认在主线程执行（通过 ConcurrencyLimiter 控制并发）。WorkerPool 线程池执行作为可选优化保留：ManagerAgent 可通过 `execution: 'worker'` 配置将特定 WorkerAgent 分配到 WorkerPool。Worker ↔ Manager 跨线程通信复用现有 WorkerProtocol。

**Phase 2 — Skills 系统**
- SkillLoader、SKILL.md 解析
- 内置 Skills 编写
- Skills IPC Bridge 和前端管理页

**Phase 3 — Memory 增强**
- MemoryExtractor 自动事实提取
- AgentMemory Agent 级记忆
- 记忆注入机制

**Phase 4 — 完善**
- 错误处理和容错机制
- 新增 4 个 WorkerAgent（TestAgent、DesignAgent、ETLAgent、VizAgent）
- Agent Topology 可视化页面（前端）
- 监控和日志增强
- 前端 TaskLogs 树形展示
