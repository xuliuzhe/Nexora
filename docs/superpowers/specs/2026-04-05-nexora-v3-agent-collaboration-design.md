# Nexora v3 — Slack 风格多 Agent 协作平台设计

> 状态：Approved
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
  mentions: string[]      // @mention 的 agent names，Dispatcher 解析用
  metadata?: {
    handoffTo?: string
    handoffFrom?: string
    handoffReason?: string
    taskId?: string
    toolCalls?: ToolCallRecord[]
    previousStatus?: string   // blocked 恢复用
  }
  createdAt: string
}
```

**与 LLM API 的 role 映射**：

Message 的 `author.type` 和 LLM API 的 `role` 是不同层面的概念。存储用 `author`，调 LLM 时转换：

| author.type | LLM role | 说明 |
|-------------|----------|------|
| user | user | 用户消息 |
| agent（自己） | assistant | 当前 agent 之前的回复 |
| agent（其他） | user | 其他 agent 的交接内容，作为 user 消息传入 |
| system | system | 仅用于 system prompt，不存入 messages |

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
  previousStatus?: string     // blocked 恢复用
  verifyCount: number         // 已验证次数
  maxVerifyAttempts: number   // 上限，默认 3
  evidence: string[]          // 验证证据（命令输出等）
  createdAt: string
  updatedAt: string
}
```

`parentTaskId` 语义：**逻辑分组**，不是执行依赖。父 Task 不参与状态机，仅用于 UI 分组展示。父 Task 可手动标记 done，不要求子 Task 全部完成。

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
| todo → executing | 新 Task 创建后，系统触发 handoff 判断（便宜模型根据 channel 成员选择 assignee） | 系统 |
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
  id: string            // LLM 返回的 tool_use id
  toolName: string
  input: unknown
  output: string
  success: boolean
  timestamp: string
}
```

## 3. Agent 执行模型

### 3.1 AgentRunner（替代 QueryEngine）

去掉 v2 的 QueryEngine，新建一个更简单的 **AgentRunner**，负责 LLM API 调用 + tool_use 循环。

> **说明**：LLM API（Claude/OpenAI）返回 tool_use 意图后，调用方必须执行工具、把结果喂回去、再次调 API。AgentRunner 就是做这件事的最小循环，比 QueryEngine 轻量（不管 agent 选择、记忆加载、自动升级等）。

```typescript
interface AgentRunnerConfig {
  model: string                // 具体模型 ID
  tools: ToolDefinition[]      // 可用工具列表
  maxRounds: number            // 工具循环上限，默认 20
  onToolCall?: (call: ToolCall) => void    // 流式回调
  onToolResult?: (result: ToolResult) => void
}

interface AgentRunResult {
  content: string
  messages: Message[]          // 完整对话历史
  toolCalls: ToolCallRecord[]  // 所有工具调用记录
  usage: { inputTokens: number; outputTokens: number }
}
```

执行流程：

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
AgentRunner 循环（最多 maxRounds 轮）:
  1. 调用 LLM API（messages + tools）
  2. 如果响应包含 tool_use → 执行工具 → 结果追加到 messages → 回到 1
  3. 如果响应是纯文本（无 tool_use）→ 循环结束
  4. 如果达到 maxRounds → 强制结束，返回已有内容
    │
    ▼
返回 AgentRunResult
```

与 v2 QueryEngine 的区别：
- 不负责 agent 选择（由 Dispatcher/handoff 处理）
- 不负责记忆加载（由调用方组装 system prompt）
- 不负责自动升级（v3 不需要此机制）
- 更少的职责 = 更简单的代码

### 3.2 工具权限

所有 agent 共享相同的工具集（Bash、FileRead、FileWrite、Grep、Glob、FileEdit、WebFetch）。不按 agent 隔离工具权限。

理由：这是个人工作站，单用户场景，agent 都是用户自己创建的。安全隔离的投入产出比不合理。

如果未来需要工具隔离，可以在 agent.yaml 加可选的 `tools` 字段来限制。

### 3.3 上下文注入

### 3.4 上下文注入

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

### 3.5 模型路由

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

MEMORY.md 超过 180 行时触发压缩：
- 使用文件锁保护写入（复用 storage/lock.ts 的 withFileLock）
- 压缩过程：读取 → 便宜模型合并去重 → 原子重写
- 拆分细节到专题文件（如 `memory/typescript.md`）
- 压缩期间新写入排队等待锁释放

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
2. 系统在主时间线创建一条 summary 消息，初始 content 为 "⏳ {agent} 正在处理..."
3. Agent 的所有工作输出（推理、工具调用）写入该 summary 的 Thread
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
| 成本追踪 | **保留**，每次 AgentRunner 调用完成后记录一条 CostEntry（含 agentName + channelId） |

## 15. 不在 v3 范围内

- 用户权限管理（单用户场景）
- 飞书/微信集成（后续考虑）
- 工作流可视化编辑器（先 YAML 手写）
- Agent 市场/共享（先本地使用）
- 多模型 provider 热切换（保持现有 cheap/expensive 双模型配置）
