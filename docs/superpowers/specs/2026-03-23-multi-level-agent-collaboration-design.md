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

---

## 2. 三层架构与角色职责

### 2.1 类继承结构

```
BaseAgent（抽象基类）
  ├─ name, config, skills[], tools[]
  ├─ execute(task, context): AgentTaskResult
  └─ getSystemPrompt(): string

├── DirectorAgent extends BaseAgent
│     ├─ managers: Map<string, ManagerAgent>
│     ├─ planner: TaskPlanner
│     ├─ classifier: IntentClassifier
│     └─ executeWithPlan(task): 拆解 → 分配 → 监控 → 汇总

├── ManagerAgent extends BaseAgent
│     ├─ workers: Map<string, WorkerAgent>
│     ├─ director: DirectorAgent（上级引用）
│     ├─ delegateToWorker(subTask, worker)
│     └─ requestCollaboration(peer, request)

└── WorkerAgent extends BaseAgent
      ├─ manager: ManagerAgent（上级引用）
      ├─ allowedTools: string[]
      └─ execute(): 调用 LLM + Tools 完成具体工作
```

### 2.2 Layer 1 — DirectorAgent（总监层）

**继承自**：现有 CoordinatorAgent 的逻辑提取到 BaseAgent 后，DirectorAgent 在其基础上扩展。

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

在现有 AgentBus（EventEmitter）上新增：

```typescript
// 新增事件类型
type AgentBusEvent =
  | 'task.assign'       // 上级→下级：分配任务
  | 'task.report'       // 下级→上级：进度/结果汇报
  | 'collab.request'    // 经理→经理：请求协作
  | 'collab.data'       // 经理→经理：共享中间数据
  | 'collab.response'   // 经理→经理：协作结果
  | 'broadcast.context' // 总监→全体：上下文更新
  | 'broadcast.cancel'  // 总监→全体：取消任务

// 新增订阅维度
bus.onFromSuperior(agentName, handler)    // 只听上级消息
bus.onFromSubordinate(agentName, handler) // 只听下级消息
bus.onFromPeer(agentName, handler)        // 只听同级消息
bus.broadcast(event, data)                // 全局广播
```

### 3.3 横向协作流程

经理之间的协作不需要经过总监审批，但总监能监听到协作事件：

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

注入预算：最多 2000 tokens（可配置）。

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

注入预算：最多 2000 tokens。优先级：Agent 记忆 > 高置信度用户记忆 > 低置信度。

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

### 6.1 TaskPlan 数据结构

```typescript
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

```typescript
class PlanExecutor {
  async execute(plan: TaskPlan): Promise<PlanResult> {
    // 1. 拓扑排序，找出可并行的步骤
    // 2. 并行执行无依赖的步骤
    // 3. 步骤完成后，解锁依赖它的后续步骤
    // 4. 重复直到所有步骤完成
    // 5. 汇总所有结果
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

复用现有 `task_logs` 表，增加层级信息：

```sql
ALTER TABLE task_logs ADD COLUMN parent_task_id TEXT;  -- 父任务 ID（形成任务树）
ALTER TABLE task_logs ADD COLUMN agent_layer TEXT;      -- 'director'|'manager'|'worker'
ALTER TABLE task_logs ADD COLUMN plan_step_id TEXT;     -- 对应 TaskPlan 中的步骤 ID
```

前端 TaskLogs 页面增强：
- 树形展示：总监任务 → 经理子任务 → 员工工作项
- 实时状态：进行中 / 成功 / 失败 / 重试中
- 耗时统计：每层执行时长、token 消耗

---

## 9. 文件结构变更

### 9.1 新增文件（约 22 个）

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

skills/                       # 项目根新增目录
  builtin/                    # 8 个内置 Skills
  custom/                     # 用户自定义
```

### 9.2 修改文件（约 8 个）

- `src/main/agent/AgentBus.ts` — 增加层级通信事件和订阅维度
- `src/main/agent/AgentRegistry.ts` — 支持层级注册
- `src/main/agent/IntentClassifier.ts` — 适配经理层级
- `src/main/bootstrap.ts` — 初始化三层 Agent 树
- `src/main/memory/LongTermMemory.ts` — 增加置信度字段
- `src/main/memory/ShortTermMemory.ts` — 增加摘要压缩
- `src/main/memory/MemoryRetriever.ts` — 整合三层记忆
- `src/main/database/migrations.ts` — 新增表和字段
- `src/shared/ipcChannels.ts` — 新增 Skill IPC 通道

---

## 10. 实现优先级

建议分阶段实现：

**Phase 1 — 基础层级**（核心）
- BaseAgent、DirectorAgent、ManagerAgent、WorkerAgent 类
- AgentBus 层级通信扩展
- TaskPlanner + PlanExecutor
- 数据库迁移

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
- 监控和日志增强
- 前端 TaskLogs 树形展示
