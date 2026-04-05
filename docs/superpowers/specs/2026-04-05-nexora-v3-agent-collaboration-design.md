# Nexora v3 — Slack 风格多 Agent 协作平台设计

> 状态：Draft
> 日期：2026-04-05
> 作者：用户 + Claude

## 1. 概述

### 1.1 背景

Nexora v2 是一个个人 AI 工作站，有自建的 QueryEngine 工具循环、WorkflowExecutor、三级记忆、Slack 风格 UI。但存在"什么都做但什么都半成品"的问题。

参考 oh-my-claudecode (OMC) 的多 Agent 编排思路，v3 重新定位为 **Slack 风格的多 Agent 协作平台**：

- 每个问题一个 Channel，多 Agent 协同解决
- Agent 像同事一样可见、可交互、可监督
- 验收标准驱动的任务循环，坚持完成不半途而废
- 自动沉淀记忆和工作流，省 token

### 1.2 核心理念

| 理念 | 说明 |
|------|------|
| **Agent 是同事** | 不是隐藏的后台进程，是 Channel 里可见的参与者 |
| **Thread 隔离上下文** | 每个 agent 在自己的 Thread 里工作，互不污染 |
| **验收驱动** | 每个 Task 有明确验收标准，verify/fix 循环直到真正完成 |
| **自判断流转** | Agent 完成后自己决定交给谁，缺人不会卡死 |
| **能力沉淀** | 记忆自动积累，工作流确认后保存，下次复用省 token |

### 1.3 关键决策

| 决策 | 选择 | 原因 |
|------|------|------|
| LLM 执行引擎 | 去掉 QueryEngine，直调 LLM API | 减少维护负担，LLM 原生 tool_use 已足够 |
| Agent 存储 | 目录化（agents/name/） | agent.yaml + AGENT.md + memory/ 放在一起 |
| 协作方式 | 手动邀请 agent 到 Channel | 用户控制谁参与 |
| 流转模式 | Agent 自判断下一步 | 便宜模型一次调用，灵活不卡死 |
| 迁移策略 | 全新设计，不兼容旧数据 | 更干净的数据模型 |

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
model: expensive    # cheap | expensive
```

字段说明：

- `name`：显示名，在 Channel 中展示
- `description`：角色描述，其他 agent 通过此判断协作对象
- `skills`：能力标签，辅助流转判断
- `model`：该 agent 执行任务时使用的模型档次

不再需要 `tools`、`maxToolRounds`、`memoryScope` — 直调 LLM API 后这些由 API 自身管理。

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
  parentTaskId?: string       // 支持子任务
  verifyCount: number         // 已验证次数
  maxVerifyAttempts: number   // 上限，默认 3
  evidence: string[]          // 验证证据（命令输出等）
  createdAt: string
  updatedAt: string
}
```

#### Task 状态机

```
todo → executing → verifying ─┬→ done
                               │
                               └→ fixing → verifying（循环）

特殊状态：
  任何状态 → blocked（等用户输入）
  verifying 达到 maxVerifyAttempts → escalated（上报用户）
```

### 2.5 ToolCallRecord

```typescript
interface ToolCallRecord {
  toolName: string
  input: unknown
  output: string
  success: boolean
  timestamp: string
}
```

## 3. Agent 执行模型

### 3.1 直调 LLM API

去掉自建 QueryEngine 的工具循环，改为直接调用 LLM API（Claude/OpenAI）的原生 tool_use 能力。

```
Agent 被触发
    │
    ▼
组装 system prompt:
  1. agent.yaml description
  2. AGENT.md 全文
  3. memory/MEMORY.md（限 200 行）
  4. Task 信息 + 验收标准（如果在 Channel）
  5. 交接摘要（如果是 handoff）
    │
    ▼
调用 LLM API:
  model: agent.model 对应的具体模型
  messages: [system, ...context, user_input]
  tools: 可用工具列表（Bash, FileRead, FileWrite 等）
    │
    ▼
返回结果:
  - content: agent 的回复
  - toolCalls: 工具调用记录
  - usage: token 消耗
```

Nexora 不管理工具循环，LLM API 自己处理多轮 tool_use。Nexora 只负责：
- 组装 system prompt
- 调 API
- 记录结果到 Thread
- 在主时间线发 summary

### 3.2 上下文注入

每个 agent 的上下文独立且精简：

| 来源 | 内容 | 大小 |
|------|------|------|
| agent.yaml | description | 几行 |
| AGENT.md | 核心指令 | ~100 行 |
| MEMORY.md | 积累经验 | ≤200 行 |
| Task 信息 | 描述 + 验收标准 | 几十行 |
| 交接摘要 | 上个 agent 的产出要点 | 几十行 |
| Thread 历史 | 自己的 Thread 对话 | 按需 |

**不包含**：
- 其他 agent 的 Thread 内容
- 主时间线的全部对话
- 其他 Task 的执行细节

### 3.3 模型路由

```
agent.yaml model: cheap    → 配置的便宜模型
agent.yaml model: expensive → 配置的贵模型

系统内部路由（Dispatcher、handoff 判断）→ 强制 cheap
Agent 实际工作 → 按 agent.yaml 配置
记忆沉淀反思 → cheap
```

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

### 5.3 交接摘要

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

**Agent 拆解**：Planner 类 agent 将大需求拆解为多个 Task，自动生成验收标准。

### 6.2 完整生命周期

```
1. 创建（todo）
   来源：用户手动 或 Planner agent 拆解

2. 认领（executing）
   Agent 自判断"这个任务适合我" → assignee 设为该 agent
   Agent 在自己的 Thread 里开始工作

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
   所有 Task done → 触发工作流沉淀提议
```

### 6.3 并行执行

Channel 内多个 Task 可以并行推进：

```
Channel #实现用户认证
├── T1: JWT 工具函数     [done ✅]
├── T2: 登录接口         [verifying 🔍]  ← 测试小李在验
├── T3: refresh token    [executing ⚡]  ← 程序员小张在做
└── T4: 错误处理         [todo 📋]       ← 还没人接
```

Task 之间可以有依赖关系（`parentTaskId`），但同级 Task 默认可并行。

## 7. 能力沉淀

### 7.1 记忆沉淀（自动）

每个 Task 完成后，系统用便宜模型问执行者 agent：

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

MEMORY.md 接近 200 行时，便宜模型做一次压缩：
- 合并重复条目
- 删除过时内容
- 拆细节到专题文件（如 `memory/typescript.md`）

### 7.2 工作流沉淀（用户确认）

Channel 所有 Task 完成后，系统分析协作过程，判断是否可沉淀为工作流。

- 不适合（太特殊）→ 只保留记忆
- 适合 → 生成工作流 YAML 草稿 → 问用户确认 → 保存到 `workflows/`

沉淀的工作流下次可被识别并复用，跳过 LLM 调用。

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
2. Agent 开始工作，系统在主时间线创建一条 summary 占位消息
3. Agent 的所有工作输出（推理、工具调用）写入该 summary 的 Thread
4. Agent 完成后更新主时间线 summary（"✅ T1 完成" 或 "❌ T2 验证失败"）
5. 用户可在 Thread 里与 agent 交互，不影响主时间线
```

### 8.3 Thread 内的用户消息路由

用户在 Thread 里发言 → 直接发给该 Thread 的 agent，不经过 Dispatcher。

## 9. DM 模式

`type: "dm"` 的 Channel：

- 只有用户和一个 agent
- 无 Pipeline、无 Task、无 Dispatcher
- 消息直接给该 agent
- Agent 上下文：AGENT.md + memory + 对话历史
- 用途：问专业问题、下指令、查记忆、闲聊

## 10. 省 Token 策略

### 10.1 三层节省

| 层级 | 手段 | Token 消耗 |
|------|------|-----------|
| L1 工作流复用 | 已沉淀的工作流直接执行 | 0 |
| L2 便宜模型 | Dispatcher + handoff 判断 + 记忆沉淀 | 极低 |
| L3 贵模型 | Agent 执行实际任务 | 按需 |

### 10.2 上下文隔离

- 每个 agent 只看自己的 Thread，不看其他 agent 的
- 交接只传摘要，不传完整过程
- MEMORY.md 限 200 行
- 主时间线不注入 agent 上下文（agent 不需要看全局聊天记录）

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

workflows/
└── *.yaml                     # 沉淀的工作流
```

### 11.2 JSONL 格式

继续使用现有的 JSONL 追加写 + 文件锁机制。

Channel 文件示例：
```jsonl
{"_meta":true,"id":"ch-1","name":"实现用户登录","type":"channel","members":["programmer","architect"],"createdAt":"...","archived":false}
{"id":"m1","channelId":"ch-1","author":{"type":"user","name":"user"},"content":"实现JWT登录","messageType":"text","createdAt":"..."}
{"id":"m2","channelId":"ch-1","author":{"type":"agent","name":"架构师老王"},"content":"✅ 拆解为3个Task","messageType":"summary","createdAt":"..."}
{"id":"t1","channelId":"ch-1","threadId":"m2","author":{"type":"agent","name":"架构师老王"},"content":"分析需求...","messageType":"text","createdAt":"..."}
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
GET    /api/channels/:id/messages       主时间线消息（分页）
POST   /api/channels/:id/messages       发送消息（触发 Dispatcher）
GET    /api/channels/:id/threads/:msgId Thread 内消息
POST   /api/channels/:id/threads/:msgId Thread 内回复
```

### 12.3 Task

```
GET    /api/channels/:id/tasks          Task 列表（可过滤 status）
POST   /api/channels/:id/tasks          创建 Task（含 acceptanceCriteria）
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

### 12.5 Workflow

```
GET    /api/workflows                   列出沉淀的工作流
POST   /api/workflows                   保存工作流
```

### 12.6 WebSocket

保持 `/ws` 端点，消息类型：

```
channel_message   新消息（主时间线或 Thread）
task_update       Task 状态变更
agent_status      Agent 在线/忙碌/空闲
handoff           Agent 间交接事件
```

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
| QueryEngine (工具循环) | **删除**，改为直调 LLM API |
| WorkflowExecutor | **保留**，用于沉淀后的工作流执行 |
| Agent YAML + Registry | **重构**，从平铺 YAML 改为目录化 |
| ChannelStore | **重写**，新数据模型 |
| TaskStore | **重写**，加验收标准 + 状态机 |
| 三级记忆 | **简化**，记忆跟着 agent 走（agent/name/memory/） |
| Router Agent | **替换**为 Dispatcher 路由逻辑 |
| WebSocket | **保留**，扩展消息类型 |
| 前端 Slack 布局 | **保留**，加新组件 |
| AgentExecutor | **重写**，简化为直调 LLM |
| Bootstrap | **重写**，适配新架构 |
| 成本追踪 | **保留** |
| 工具系统 (buildTool) | **保留**，作为 LLM tool_use 的工具定义 |

## 15. 不在 v3 范围内

- 用户权限管理（单用户场景）
- 飞书/微信集成（后续考虑）
- 工作流可视化编辑器（先 YAML 手写）
- Agent 市场/共享（先本地使用）
- 多模型 provider 热切换（保持现有 cheap/expensive 双模型配置）
