# Nexora v3 — Slack 风格多 Agent 协作平台设计

> 状态：Approved
> 日期：2026-04-05
> 作者：用户 + Claude

## 1. 概述

### 1.1 背景

Nexora v2 是一个个人 AI 工作站，有自建的 QueryEngine 工具循环、WorkflowExecutor、三级记忆、Slack 风格 UI。但存在"什么都做但什么都半成品"的问题——自建 LLM 引擎的投入产出比太低。

参考 oh-my-claudecode (OMC) 的思路，v3 做一个关键转变：**不再自建 LLM 执行引擎，直接用 Claude Code SDK 作为运行时**。Nexora 专注做编排层。

### 1.2 核心理念

| 理念 | 说明 |
|------|------|
| **不造轮子** | 用 Claude Code SDK 做 LLM 执行，Nexora 只做编排 |
| **Agent 是同事** | 不是隐藏的后台进程，是 Channel 里可见的参与者 |
| **Thread 隔离上下文** | 每个 agent 在自己的 Thread 里工作，互不污染 |
| **验收驱动** | 每个 Task 有明确验收标准，verify/fix 循环直到真正完成 |
| **自判断流转** | Agent 完成后自己决定交给谁，缺人不会卡死 |
| **能力沉淀** | 记忆自动积累，下次复用省 token |

### 1.3 关键决策

| 决策 | 选择 | 原因 |
|------|------|------|
| LLM 执行引擎 | Claude Code SDK (`@anthropic-ai/claude-agent-sdk`) | 不造轮子，工具/循环/流式全部现成 |
| Agent 存储 | 目录化（agents/name/） | agent.yaml + AGENT.md + memory/ 放在一起 |
| 协作方式 | 手动邀请 agent 到 Channel | 用户控制谁参与 |
| 流转模式 | Agent 自判断下一步 | 便宜模型一次调用，灵活不卡死 |
| 迁移策略 | 全新设计，不兼容旧数据 | 更干净的数据模型 |
| 工作流沉淀 | 推迟到 v3.1 | v3 专注记忆沉淀，先跑通核心流程 |

## 2. 数据模型

### 2.1 Agent

#### 目录结构

```
agents/
├── programmer/
│   ├── agent.yaml          # 角色定义
│   ├── AGENT.md            # 核心指令（类似 CLAUDE.md）
│   └── memory/
│       ├── MEMORY.md       # 自动积累（始终注入，限 200 行）
│       └── *.md            # 专题知识文件
│
├── architect/
│   ├── agent.yaml
│   ├── AGENT.md
│   └── memory/
│       └── MEMORY.md
```

#### agent.yaml

```yaml
name: 程序员小张
description: 全栈开发，擅长 TypeScript/React/Hono
skills:
  - coding
  - debugging
  - testing
model: expensive    # cheap | standard | expensive
```

字段说明：

- `name`：显示名，在 Channel 中展示
- `description`：角色描述，其他 agent 通过此判断协作对象
- `skills`：能力标签，辅助流转判断
- `model`：该 agent 执行任务时使用的模型档次
  - `cheap`：简单查询、路由判断（如 claude-haiku）
  - `standard`：一般编码任务（如 claude-sonnet）
  - `expensive`：复杂推理、架构设计（如 claude-opus）

v2 的 `tools`、`maxToolRounds`、`memoryScope`、`systemPrompt`、`autoUpgrade` 全部不再需要——执行由 Claude Code SDK 处理，指令通过 AGENT.md 注入。

#### AGENT.md

用户维护的核心指令文件，类似 CLAUDE.md。示例：

```markdown
# 程序员小张

## 技术栈
- Runtime: Bun
- 后端: Hono
- 前端: React 19 + Tailwind v4

## 规则
- 文件不超过 300 行
- 永远用 TypeScript strict mode
- 提交前跑 bun run check
```

#### memory/

- `MEMORY.md`：始终注入上下文，限 200 行，自动积累
- 其他 `*.md`：专题知识文件，按需加载

### 2.2 Channel

```typescript
interface Channel {
  id: string              // UUID
  name: string            // "实现用户登录"
  type: "channel" | "dm"
  members: string[]       // agent names
  dmAgent?: string        // type=dm 时，对应的 agent name
  createdAt: string       // ISO 8601
  archived: boolean
}
```

- `channel`：任务协作空间，可邀请多个 agent
- `dm`：和某个 agent 的一对一私聊，无 Pipeline 无 Task

### 2.3 Message

```typescript
interface Message {
  id: string
  channelId: string
  threadId?: string       // 非空 = 属于某个 Thread
  author: {
    type: "user" | "agent" | "system"
    name: string
  }
  content: string
  messageType: "text" | "handoff" | "summary" | "system"
  mentions: string[]      // @mention 的 agent names，Dispatcher 解析用
  metadata?: {
    handoffTo?: string
    handoffFrom?: string
    handoffReason?: string
    taskId?: string
    toolCalls?: ToolCallRecord[]
  }
  createdAt: string
}
```

**与 Claude Code SDK 的关系**：

Message 是 Nexora 的存储格式，和 Claude Code SDK 内部的消息格式无关。SDK 的 `query()` 接收 prompt 字符串，Nexora 负责把 AGENT.md + memory + 交接摘要组装成 system prompt 传入。SDK 返回的流式消息由 Nexora 转换为 Message 写入 Thread。

**DM 模式下**，`messageType` 只允许 `text`。`handoff`/`summary`/`system` 仅出现在 `type: "channel"` 的 Channel 中。

消息类型说明：

| type | 出现位置 | 说明 |
|------|----------|------|
| `text` | 主时间线 / Thread | 用户或 agent 的普通消息 |
| `summary` | 主时间线 | agent 的产出摘要，关联一个 Thread |
| `handoff` | 主时间线 | 交接记录：从谁到谁，为什么 |
| `system` | 主时间线 | 系统事件：agent 加入/离开、Task 状态变更 |

### 2.4 Task

```typescript
interface Task {
  id: string
  channelId: string
  title: string
  description: string
  acceptanceCriteria: string[]
  status: "todo" | "executing" | "verifying" | "fixing"
        | "done" | "blocked" | "escalated"
  assignee?: string           // 当前执行的 agent
  verifier?: string           // 验证的 agent
  parentTaskId?: string       // 子任务分组（非执行依赖）
  dependsOn: string[]         // 依赖的 Task ID，这些 Task 必须 done 后才能开始
  previousStatus?: string     // blocked 恢复用
  verifyCount: number         // 已验证次数
  maxVerifyAttempts: number   // 上限，默认 3
  evidence: string[]          // 验证证据（命令输出等）
  createdAt: string
  updatedAt: string
}
```

`parentTaskId` 语义：**逻辑分组**，仅用于 UI 分组展示。

`dependsOn` 语义：**执行依赖**。Task 只有在所有 `dependsOn` 的 Task 状态为 `done` 时才能从 `todo` 转为 `executing`。

#### Task 状态机

```
todo ──────→ executing ──→ verifying ──┬→ done
  ↑              │             │        │
  │              ↓             ↓        │
  │          blocked(e)    blocked(v)   │
  │              │             │        │
  │              ↓             ↓        │
  │          executing     verifying    │
  │                            │        │
  │                            ↓        │
  │                         fixing ─→ verifying（循环）
  │                            │
  │                            ↓
  │                        blocked(f)
  │                            │
  │                            ↓
  │                         fixing
  │
  └─────── escalated ←── verifying（达到 maxVerifyAttempts）
```

状态转换的触发条件和执行者：

| 转换 | 触发条件 | 执行者 |
|------|----------|--------|
| todo → executing | dependsOn 全部 done + 系统触发 handoff 判断选择 assignee | 系统 |
| executing → verifying | Agent 完成工作，自判断交给谁验证 | 当前 agent |
| executing → blocked | Agent 需要用户输入或外部信息 | 当前 agent |
| blocked → 恢复到之前状态 | 用户在主时间线或 Thread 回复，系统检测到 blocked task 并恢复 | 系统（用户回复触发） |
| verifying → done | Verifier 确认所有 acceptanceCriteria 通过 | verifier agent |
| verifying → fixing | Verifier 发现失败项，verifyCount < max | verifier agent |
| verifying → escalated | verifyCount >= maxVerifyAttempts | 系统 |
| fixing → verifying | 执行者修复完成，重新提交验证 | assignee agent |
| escalated → todo | 用户手动干预（重新分配/修改验收标准/取消） | 用户 |

`blocked` 恢复规则：系统记录进入 blocked 前的状态（`previousStatus` 字段），用户回复后自动恢复。

`escalated` 处理：用户可以选择：
1. 修改 acceptanceCriteria 降低标准 → 重置 verifyCount → status: todo
2. 手动分配给其他 agent → 重置 verifyCount → status: todo
3. 手动标记 done（跳过验证）
4. 删除 Task

### 2.5 ToolCallRecord

```typescript
interface ToolCallRecord {
  id: string            // Claude Code SDK 返回的 tool_use id
  toolName: string
  input: unknown
  output: string
  success: boolean
  timestamp: string
}
```

## 3. Agent 执行模型

### 3.1 Claude Code SDK 驱动

Agent 执行任务时，Nexora 调用 `@anthropic-ai/claude-agent-sdk` 的 `query()` 函数。不自建工具循环、不自建工具集——全部由 Claude Code SDK 处理。

```typescript
import { query } from "@anthropic-ai/claude-agent-sdk"

async function runAgent(agent: AgentConfig, input: string, ctx: RunContext) {
  const systemPrompt = await buildSystemPrompt(agent, ctx)

  const stream = query({
    prompt: input,
    options: {
      systemPrompt,
      model: resolveModel(agent.model),  // cheap/standard/expensive → 具体模型 ID
      cwd: projectDir,
      maxTurns: 20,
      tools: ["Bash", "Read", "Edit", "Write", "Grep", "Glob"],
      permissionMode: "bypassPermissions",
    }
  })

  for await (const msg of stream) {
    // 写入 Thread（实时可见）
    await appendToThread(ctx.channelId, ctx.threadId, msg)
    // WebSocket 推送（前端实时更新）
    broadcast({ type: "channel_message", channelId: ctx.channelId, message: msg })

    if (msg.type === "result" && msg.subtype === "success") {
      // 记录成本
      await costTracker.record({
        agentName: agent.name,
        channelId: ctx.channelId,
        costUsd: msg.total_cost_usd,
        usage: msg.usage,
        modelUsage: msg.modelUsage,
      })
    }
  }
}
```

与 v2 对比：

| v2 | v3 |
|----|-----|
| 自建 QueryEngine (工具循环) | Claude Code SDK `query()` |
| 自建 BashTool/FileReadTool 等 10+ 工具 | Claude Code 内置工具 |
| 自建 LLM client 封装 | SDK 内部处理 |
| 自建 ToolRegistry + buildTool | 不需要 |
| AgentExecutor (选模型+加记忆+autoUpgrade) | 简单的 `runAgent()` 函数 |

**整个 `packages/server/src/engine/` 目录可以删除。**

### 3.2 System Prompt 组装

```
System Prompt =
  1. agent.yaml description（角色定位）
  2. AGENT.md 全文（核心指令）
  3. memory/MEMORY.md（限 200 行，积累的经验）
  4. Task 信息 + 验收标准（如果在 Channel 执行 Task）
  5. 交接摘要（如果是 handoff）
```

每个 agent 的上下文独立且精简：

| 来源 | 内容 | 大小 |
|------|------|------|
| agent.yaml | description | 几行 |
| AGENT.md | 核心指令 | ~100 行 |
| MEMORY.md | 积累经验 | ≤200 行 |
| Task 信息 | 描述 + 验收标准 | 几十行 |
| 交接摘要 | 上个 agent 的产出要点 | 几十行 |

**不包含**：其他 agent 的 Thread 内容、主时间线的全部对话、其他 Task 的执行细节。

### 3.3 模型路由

```
agent.yaml model 字段     →  具体模型 ID（从 .nexora/settings.json 读取）
  cheap                   →  settings.cheap.model（如 claude-haiku-4-5）
  standard                →  settings.standard.model（如 claude-sonnet-4-6）
  expensive               →  settings.expensive.model（如 claude-opus-4-6）

系统内部路由（Dispatcher、handoff 判断、记忆沉淀）→ 强制 cheap
Agent 执行实际任务 → 按 agent.yaml model 配置
```

### 3.4 工具权限

所有 agent 共享相同的工具集（Claude Code 内置的 Bash、Read、Edit、Write、Grep、Glob 等）。不按 agent 隔离工具权限。

理由：个人工作站，单用户场景。如果未来需要隔离，可以在 agent.yaml 加可选的 `tools` 字段，传入 SDK 的 `tools` option。

## 4. 消息路由（Dispatcher）

用户在 Channel 发消息时，Dispatcher 决定发给谁。

### 4.1 路由规则

按优先级从高到低：

```
1. @mention     → 发给指定 agent（0 token）
2. Thread 回复  → 发给该 Thread 的 agent（0 token）
3. 上下文推断   → 便宜模型判断（几十 token）
```

### 4.2 规则 3 的推断 prompt

```
你是消息路由器。用户在 Channel 里发了一条消息，请决定发给谁。

Channel 成员及当前状态：
- 程序员小张：正在执行 T2
- 架构师老王：空闲
- 测试小李：正在验证 T1

用户消息："{message}"

回答 JSON: { "target": "agent name", "reason": "..." }
```

Dispatcher 的推断也通过 Claude Code SDK 的 `query()` 调用，使用 cheap 模型，`maxTurns: 1`（不需要工具）。

### 4.3 Fallback 和错误处理

| 场景 | 处理 |
|------|------|
| Channel 无成员 | 不触发 Dispatcher，提示用户先邀请 agent |
| 便宜模型返回格式错误 | 重试一次，仍失败则提示用户 @mention 指定 |
| 便宜模型返回不存在的 agent | 从 Channel members 中选第一个空闲的 |
| 所有 agent 都在忙（executing） | 消息排队，agent 完成当前任务后处理队列 |
| @mention 的 agent 不在 Channel | 提示用户该 agent 未加入，建议 /invite |

## 5. Agent 间流转

### 5.1 自判断机制

Agent 完成工作后，系统用便宜模型让 agent 判断下一步：

```
你刚完成了：[实现 JWT 工具函数]
Channel 成员：
- 架构师老王：擅长 architecture, code-review（空闲）
- 测试小李：擅长 testing, qa（空闲）

请决定下一步：
1. handoff — 交给某个成员继续（说明交给谁、为什么、交接摘要）
2. self — 自己继续处理（说明做什么）
3. user — 需要用户确认或输入

JSON: { "action": "handoff|self|user", "target": "...", "reason": "...", "summary": "..." }
```

### 5.2 三条路径

| action | 行为 | 触发条件 |
|--------|------|----------|
| `handoff` | 在主时间线发 handoff 消息，触发目标 agent | 有合适的人选 |
| `self` | 当前 agent 继续在同一 Thread 工作 | 没有合适的人选但自己能做 |
| `user` | 发系统消息暂停，等用户回复 | 需要决策或缺信息 |

### 5.3 Handoff 循环保护

每个 Channel 维护一个 handoff 历史栈。保护规则：

- **最大深度**：连续 handoff 不超过 5 次。达到上限后强制 action: user。
- **循环检测**：如果 handoff 目标在最近 3 次 handoff 历史中出现过，拒绝该 handoff，改为 action: user 并提示"检测到循环交接"。
- **历史重置**：用户发言或 Task 状态变更时重置 handoff 历史栈。

### 5.4 交接摘要

handoff 时，不传完整的 Thread 历史，只传一段**交接摘要**：

```
交接摘要 = agent 在 handoff 判断时生成的 summary 字段

包含：
- 做了什么
- 产出物（文件路径、代码片段等）
- 未解决的问题或注意事项
```

这是上下文隔离的关键——下一个 agent 只看到摘要，不看过程。

## 6. Task 生命周期

### 6.1 创建

两种方式：

**用户直接创建**：通过 UI 或消息命令创建 Task，手动填写验收标准。

**Agent 拆解**：Planner 类 agent 将大需求拆解为多个 Task，自动生成验收标准和 dependsOn 关系。

### 6.2 完整生命周期

```
1. 创建（todo）
   来源：用户手动 或 Planner agent 拆解

2. 认领（executing）
   前提：dependsOn 里的 Task 全部 done
   Agent 自判断"这个任务适合我" → assignee 设为该 agent
   Agent 在自己的 Thread 里开始工作（一次 Claude Code SDK query() 调用）

3. 完成执行（verifying）
   Agent 在主时间线发 summary
   Agent 自判断"该给谁验证"
   如果 Channel 里有 reviewer 类 agent → handoff 验证
   如果没有 → agent 自己验证 或 报告用户

4. 验证
   Verifier 逐条检查 acceptanceCriteria
   收集 evidence（命令输出、测试结果等）

   4a. 全部通过 → status: done，触发记忆沉淀
   4b. 有失败 → verifyCount++
       verifyCount < maxVerifyAttempts → status: fixing
       verifyCount >= maxVerifyAttempts → status: escalated

5. 修复（fixing）
   执行者根据 evidence 修复
   完成后 → 回到 verifying

6. Channel 完成
   所有 Task done → 触发记忆沉淀
```

### 6.3 并行执行

Channel 内多个 Task 可以并行推进，前提是 dependsOn 条件满足：

```
Channel #实现用户认证
├── T1: JWT 工具函数     [done ✅]
├── T2: 登录接口         [verifying 🔍] dependsOn: [T1]
├── T3: refresh token    [executing ⚡] dependsOn: [T1]
└── T4: 错误处理         [todo 📋]     dependsOn: [T2, T3]
```

T2 和 T3 都依赖 T1，T1 完成后它们可以并行。T4 依赖 T2 和 T3，只有都完成后才开始。

## 7. 能力沉淀（v3 只做记忆沉淀）

### 7.1 记忆沉淀（自动）

每个 Task 完成后，系统用便宜模型（一次 `query()` 调用，`maxTurns: 1`）问执行者 agent：

```
你刚完成了 [JWT 登录实现]。
回顾这次工作，有没有值得记住的经验？
比如：踩过的坑、发现的规律、项目特有的约定。
如果没有就回答'无'。

JSON: { "learnings": ["...", "..."] }
```

- 回答"无" → 不写入
- 有内容 → 追加到 `agents/{name}/memory/MEMORY.md`
- 成本：便宜模型一次调用，极低

#### 记忆格式

```markdown
## 2026-04-05 JWT 登录实现
- Bun 原生 bcrypt 和 Node 不兼容，用 Bun.password 替代
- JWT secret 从 .nexora/settings.json 读取
```

#### 记忆维护

MEMORY.md 超过 180 行时触发压缩：
- 使用文件锁保护写入（复用 storage/lock.ts 的 withFileLock）
- 压缩过程：读取 → 便宜模型合并去重 → 原子重写
- 拆分细节到专题文件（如 `memory/typescript.md`）
- 压缩期间新写入排队等待锁释放

### 7.2 工作流沉淀（v3.1，不在 v3 范围）

Channel 完成后自动提议沉淀为可复用工作流。推迟到 v3.1 实现，v3 先把核心协作流程跑通。

## 8. Thread 模型

### 8.1 主时间线 vs Thread

| | 主时间线 | Thread |
|---|---|---|
| 内容 | 摘要、交接、系统事件 | agent 工作细节、工具调用、讨论 |
| 谁看 | 所有人 | 用户 + 该 Thread 的 agent |
| 目的 | 一眼掌握全局进度 | 深入查看和介入 agent 工作 |

### 8.2 Thread 生命周期

```
1. Agent 认领 Task 或收到 handoff
2. 系统在主时间线创建一条 summary 消息，初始 content 为 "⏳ {agent} 正在处理..."
3. Agent 的所有工作输出（Claude Code SDK 流式消息）写入该 summary 的 Thread
4. Agent 完成后追加一条新的 summary 消息到主时间线（"✅ T1 完成"）
   注：不更新旧消息（JSONL append-only），而是追加新 summary
5. 用户可在 Thread 里与 agent 交互，不影响主时间线
```

### 8.3 Thread 内的用户消息路由

用户在 Thread 里发言 → 直接发给该 Thread 的 agent，不经过 Dispatcher。

## 9. DM 模式

`type: "dm"` 的 Channel：

- 只有用户和一个 agent
- 无 Pipeline、无 Task、无 Dispatcher
- 消息直接给该 agent（一次 `query()` 调用）
- Agent 上下文：AGENT.md + memory + 对话历史
- 用途：问专业问题、下指令、查记忆、闲聊

## 10. 省 Token 策略

### 10.1 三层节省

| 层级 | 手段 | Token 消耗 |
|------|------|-----------|
| L1 便宜模型 | Dispatcher + handoff 判断 + 记忆沉淀 | 极低 |
| L2 标准模型 | 一般编码/测试任务 | 适中 |
| L3 贵模型 | 只在复杂推理/架构设计时用 | 按需 |

### 10.2 上下文隔离

- 每个 agent 只看自己的 Thread，不看其他 agent 的
- 交接只传摘要，不传完整过程
- MEMORY.md 限 200 行
- 主时间线不注入 agent 上下文（agent 不需要看全局聊天记录）

### 10.3 Claude Code SDK 内置优化

- SDK 自带 prompt caching（`cache_read_input_tokens`）
- `maxBudgetUsd` 可设预算上限防止失控
- `maxTurns` 限制工具循环轮次

## 11. 存储

### 11.1 目录结构

```
data/
├── channels/
│   └── {channelId}.jsonl      # 第一行 Channel meta，后续行 Message
├── tasks/
│   └── {channelId}.jsonl      # 该 Channel 的 Task 列表
└── cost/
    └── YYYY-MM.jsonl          # 月度成本追踪

agents/
├── {name}/
│   ├── agent.yaml
│   ├── AGENT.md
│   └── memory/
│       ├── MEMORY.md
│       └── *.md

workflows/                     # v3.1 使用
└── *.yaml
```

### 11.2 JSONL 格式

继续使用现有的 JSONL 追加写 + 文件锁机制。

Channel 文件示例：
```jsonl
{"_meta":true,"id":"ch-1","name":"实现用户登录","type":"channel","members":["programmer","architect"],"createdAt":"...","archived":false}
{"id":"m1","channelId":"ch-1","author":{"type":"user","name":"user"},"content":"实现JWT登录","messageType":"text","mentions":[],"createdAt":"..."}
{"id":"m2","channelId":"ch-1","author":{"type":"agent","name":"架构师老王"},"content":"⏳ 正在拆解需求...","messageType":"summary","mentions":[],"createdAt":"..."}
{"id":"t1","channelId":"ch-1","threadId":"m2","author":{"type":"agent","name":"架构师老王"},"content":"分析需求...","messageType":"text","mentions":[],"createdAt":"..."}
```

## 12. API 端点

### 12.1 Channel

```
GET    /api/channels                    列出所有 Channel（含 DM）
POST   /api/channels                    创建 Channel 或 DM
GET    /api/channels/:id                Channel 详情
PATCH  /api/channels/:id                更新（改名、归档）
DELETE /api/channels/:id                删除
POST   /api/channels/:id/members        邀请 agent
DELETE /api/channels/:id/members/:name  移除 agent
```

### 12.2 Message

```
GET    /api/channels/:id/messages       主时间线消息
         ?before={messageId}            cursor 分页：返回此 ID 之前的消息
         &limit={n}                     每页条数，默认 50
POST   /api/channels/:id/messages       发送消息（触发 Dispatcher）
GET    /api/channels/:id/threads/:msgId Thread 内消息（同样支持 before/limit）
POST   /api/channels/:id/threads/:msgId Thread 内回复
```

分页策略：JSONL 是 append-only，分页通过读取全量后按 ID 切片实现。消息量大时考虑加索引文件优化（不在 v3 范围内）。

### 12.3 Task

```
GET    /api/channels/:id/tasks          Task 列表（可过滤 status）
POST   /api/channels/:id/tasks          创建 Task（含 acceptanceCriteria + dependsOn）
PATCH  /api/channels/:id/tasks/:taskId  更新状态 / 分配
DELETE /api/channels/:id/tasks/:taskId  删除
```

### 12.4 Agent

```
GET    /api/agents                      Agent 列表
POST   /api/agents                      创建 Agent（生成目录）
GET    /api/agents/:name                Agent 详情
PUT    /api/agents/:name                更新 agent.yaml
GET    /api/agents/:name/instructions   读 AGENT.md
PUT    /api/agents/:name/instructions   写 AGENT.md
GET    /api/agents/:name/memory         Memory 文件列表
GET    /api/agents/:name/memory/:file   读 memory 文件
PUT    /api/agents/:name/memory/:file   写 memory 文件
```

### 12.5 WebSocket

保持 `/ws` 端点。使用 discriminated union 定义消息类型：

```typescript
type WSMessage =
  | { type: "channel_message"; channelId: string; message: Message }
  | { type: "task_update"; channelId: string; task: Task }
  | { type: "agent_status"; agentName: string; status: "idle" | "busy" }
  | { type: "handoff"; channelId: string; from: string; to: string; reason: string }
  | { type: "error"; channelId?: string; error: string }
```

客户端通过 `subscribe(channelIds)` 告诉服务端订阅哪些 Channel 的事件。

## 13. 前端

### 13.1 布局

保持 Slack 风格三列布局：

```
┌─────────────┬───────────────────┬──────────────────┐
│  Sidebar    │  Main Panel       │  Right Panel     │
│             │                   │                  │
│ Channels    │  ChatHeader       │  ThreadPanel     │
│ DMs         │  主时间线          │  或 TaskPanel    │
│             │  TaskBar          │  或 AgentDetail  │
│             │  MessageInput     │                  │
└─────────────┴───────────────────┴──────────────────┘
```

### 13.2 新增组件

| 组件 | 位置 | 功能 |
|------|------|------|
| TaskBar | Main Panel，MessageInput 上方 | 当前 Channel 的 Task 状态概览条 |
| TaskPanel | Right Panel | Task 详情：验收标准、evidence、状态历史 |
| HandoffMessage | 主时间线 | 交接消息：从谁到谁、原因 |
| SummaryMessage | 主时间线 | Agent 产出摘要，可展开跳转 Thread |
| AgentAvatar | 消息列表 | Agent 头像 + 角色颜色标识 |
| InviteAgentModal | Channel Header | 邀请 Agent 加入 Channel |

### 13.3 复用组件

- Sidebar — 结构不变，数据适配新 Channel/DM 模型
- MessageList — 适配新 messageType（summary/handoff/system）
- MessageInput — 保留 @mention 自动完成
- ThreadPanel — 结构不变，数据适配
- AgentPage — 扩展：AGENT.md 编辑器 + memory 文件管理
- CreateAgentModal — 扩展为创建目录化 agent

## 14. 与现有代码的对照

| 现有模块 | v3 处理方式 |
|----------|------------|
| engine/ 目录（QueryEngine + 所有工具 + LLM client） | **全部删除**，由 Claude Code SDK 替代 |
| AgentExecutor | **删除**，由简单的 `runAgent()` 函数替代 |
| WorkflowExecutor | **保留**，v3.1 工作流沉淀时复用 |
| Agent YAML + Registry | **重构**，从平铺 YAML 改为目录化 |
| ChannelStore | **重写**，新数据模型 |
| TaskStore | **重写**，加验收标准 + 状态机 + dependsOn |
| 三级记忆 | **简化**，记忆跟着 agent 走（agents/name/memory/） |
| Router Agent | **替换**为 Dispatcher 路由逻辑 |
| WebSocket | **保留**，扩展消息类型 |
| 前端 Slack 布局 | **保留**，加新组件 |
| Bootstrap | **重写**，适配 Claude Code SDK 初始化 |
| 成本追踪 | **简化**，直接用 SDK 返回的 `total_cost_usd` |
| 工具系统 (buildTool/ToolRegistry) | **删除**，Claude Code SDK 内置 |

## 15. 新增依赖

```
@anthropic-ai/claude-agent-sdk    # Claude Code SDK，核心执行引擎
```

移除的依赖（随 engine/ 删除）：
```
@anthropic-ai/sdk                 # 直接 API 调用，不再需要
```

## 16. 不在 v3 范围内

- 工作流沉淀（v3.1）
- 用户权限管理（单用户场景）
- 飞书/微信集成（后续考虑）
- 工作流可视化编辑器（先 YAML 手写）
- Agent 市场/共享（先本地使用）
- 非 Claude 模型支持（先绑定 Claude Code SDK，后续可替换为自建引擎）
- JSONL 索引/分页优化
