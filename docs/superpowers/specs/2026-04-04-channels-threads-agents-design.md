# Channels, Threads & Agent Management Design Spec

## Overview

Nexora v2 Slack-style 工作站的功能完善，分三个 Phase 垂直交付：

1. **Phase 1** — 清理旧系统 + 频道管理 UI
2. **Phase 2** — 线程功能完善
3. **Phase 3** — Agent 管理面板

**用户场景**：单人 + 多 Agent（无需认证/权限系统）
**设计语言**：Neo-Brutalism（4px 黑边框、block-shadow、0px 圆角、Space Grotesk 标题、全大写标签）

---

## 基础设施改进

### 文件锁一致性

现有 `ChannelStore.incrementReplyCount()` 执行读-改-写操作但未使用文件锁，与 `appendJsonl` 的 `withFileLock` 保护不一致。所有 JSONL 读-改-写操作必须统一使用 `withFileLock` 包裹整个流程。

**需要修复的方法：**
- `ChannelStore.incrementReplyCount()` — 现有，需加锁
- `ChannelStore.update()` — 新增，需加锁
- `ChannelStore.delete()` — 新增，需加锁

---

## Phase 1：清理 + 频道管理

### 1.1 清理旧 ConversationStore

**删除文件/代码：**
- `packages/server/src/storage/conversation.ts`
- `data/conversations/*.jsonl`（可先备份到 `data/_archive/`）
- `packages/shared/src/types.ts` 中仅旧系统使用的类型（`ConversationMeta`）
- `packages/shared/src/schemas.ts` 中对应的 Schema（`ConversationMetaSchema`）
- `packages/server/src/storage/paths.ts` 中的 `getConversationsDir()` 函数
- Bootstrap 中 ConversationStore 的初始化代码
- `index.ts` 中的 `/api/chat` 路由挂载（`app.route("/api/chat", ...)` 和 `realApp.route("/api/chat", ...)`）——Channel 系统已完全取代旧聊天路由
- 旧的 chat routes 文件（如果存在独立的 `routes/chat.ts`）

**保留：**
- `Message`、`ToolCall`、`ToolResult`、`MessageRole` 类型（Agent 执行通用）
- `jsonl.ts` 底层 JSONL 工具
- `ChannelStore`、`TaskStore` 及相关路由

### 1.2 频道 CRUD 完善

#### 后端

**ChannelStore 新增方法：**

```typescript
// packages/server/src/storage/channel.ts
async update(id: string, patch: { name?: string; description?: string; members?: string[] }): Promise<ChannelMeta | null>
async delete(id: string): Promise<boolean>
```

- `update`：读取 JSONL → 修改 `_meta` 行 → 重写文件（文件锁保护）
- `delete`：删除频道 JSONL 文件 + 对应的任务 JSONL 文件
  - **安全措施**：删除前检查 AgentStatusManager 中该频道是否有 busy 状态的 Agent；如有，拒绝删除并返回 409 Conflict
  - ChannelStore.appendMessage() 增加防护：对不存在的频道文件静默跳过（防止 fire-and-forget Agent 回复在频道删除后重建文件）

**新增路由：**

```
PATCH  /api/channels/:id          更新频道（name/description/members）
DELETE /api/channels/:id          删除频道
```

**Shared 新增 Schema：**

```typescript
// packages/shared/src/schemas.ts
const UpdateChannelSchema = z.object({
  name: z.string().optional(),
  description: z.string().optional(),
  members: z.array(z.string()).optional(),
})
```

#### 前端 — Create Channel Modal

**入口**：侧边栏 "CHANNELS" 标题旁的 `+` 按钮

**弹窗设计**（参考 Stitch Create Agent Modal）：
- Modal overlay: `bg-black/20 backdrop-blur-sm`
- Modal container: `bg-surface border-4 border-black block-shadow`
- Header: `CREATE NEW CHANNEL` + close 按钮
- 表单字段：
  - **CHANNEL_NAME**：text input，placeholder "e.g. #project-nexora"
  - **DESCRIPTION**：textarea，3 行，可选
  - **TYPE**：radio 选择 `channel` | `dm`（选 DM 时 Agent 列表变单选）
  - **AGENTS**：Agent 多选列表（checkbox），显示每个 Agent 的名称和状态点
- Footer: `CREATE CHANNEL` 按钮（pink accent bg + block-shadow）

**组件**：`packages/web/src/components/modals/CreateChannelModal.tsx`

#### 前端 — Channel Settings

**入口**：ChatHeader 中频道名旁的齿轮图标

**设计**：右侧弹出面板或 modal，包含：
- 频道名称编辑
- 描述编辑
- 成员管理（添加/移除 Agent）
- 删除频道按钮（二次确认弹窗）

**组件**：`packages/web/src/components/modals/ChannelSettingsModal.tsx`

### 1.3 Agent 频道绑定逻辑

**现有逻辑保持不变：**
- DM 频道：`channel.members` 中非 "user" 的成员自动应答
- 普通频道：仅 @提及的 Agent 应答

**变更点：**
- `members` 列表现在可通过 Channel Settings UI 动态修改
- MessageInput 组件的 @自动补全候选 = 当前频道的 `members`（排除 "user"）
- 新建频道时选择的 Agent 直接写入 `members`

---

## Phase 2：线程完善

### 2.1 后端 — 活跃线程列表 API

**新增路由：**

```
GET /api/threads?limit=20     返回活跃线程列表
```

**返回数据结构：**

```typescript
interface ThreadSummary {
  parentMessage: {
    id: string
    content: string       // 截断到 100 字符
    sender: { type: "user" | "agent"; name: string }
    createdAt: string
  }
  channelId: string
  channelName: string
  replyCount: number
  lastReplyAt: string       // 最后回复时间
}
```

**实现逻辑：**
- 遍历所有频道的消息，找 `replyCount > 0` 的消息
- `lastReplyAt` 的计算：遍历该线程的子消息（含 `parentId` 的消息），取最大的 `createdAt` 值
- 按 `lastReplyAt` 降序排列
- 返回前 N 条

**性能考虑**：
- 单人使用场景，频道和消息量不大，全量扫描可接受
- 支持 `offset` 参数预留分页能力：`GET /api/threads?limit=20&offset=0`
- 当线程总数 > 100 时，引入 `data/threads-index.json` 索引缓存（新消息到达时增量更新）

### 2.2 ChannelStore 增强

新增方法获取线程最后回复时间：

```typescript
async getThreadSummaries(channelId: string): Promise<ThreadSummary[]>
```

遍历频道消息，找出所有 `replyCount > 0` 的消息，并计算每个线程的最后回复时间。

### 2.3 前端 — 侧边栏 Threads 区域

**组件改造**：修改 `Sidebar.tsx` 中的 Threads section

**显示内容**：
- 每个线程项：
  - 父消息内容摘要（单行截断）
  - 频道名（如 `#all`）
  - 回复数 badge
  - 最后回复的相对时间（如 "2m ago"）
- 按最后回复时间排序
- 点击 → 导航到对应频道 + 打开 ThreadPanel

**数据获取**：
- 新增 `useThreads()` hook
- 初始加载 `GET /api/threads`
- WS 监听 `channel_message` 事件，若消息含 `parentId`，刷新线程列表

### 2.4 线程状态同步

**WebSocket 事件策略**：
- 现有 `broadcast()` 发送给所有连接，客户端按需过滤
- 线程相关事件（含 `parentId` 的 `channel_message`）**始终全局广播**，不受频道订阅过滤
- 前端 useThreads hook 监听所有 `channel_message` 事件（不限于已订阅频道）

**前端在收到含 `parentId` 的消息时：**
  1. 更新 ThreadPanel（如果该线程已打开）
  2. 更新侧边栏线程列表（replyCount + lastReplyAt）
  3. 更新主消息列表中父消息的 replyCount badge

---

## Phase 3：Agent 管理面板

### 3.1 后端 API

**路由合并**：将现有 `settings.ts` 中的 `createAgentsRoutes`、`agentWorkspace.ts` 的路由和新的 Agent CRUD 路由合并到统一的 `routes/agents.ts`，在 `index.ts` 中只挂载一次 `/api/agents`。

**Agent CRUD：**

```
GET    /api/agents                 列出所有 Agent（现有，增强返回配置详情）
GET    /api/agents/:name           Agent 详情（完整 YAML 配置 + 状态 + 频道绑定）
POST   /api/agents                 创建新 Agent（生成 YAML 文件，热加载到 AgentExecutor）
PUT    /api/agents/:name           更新 Agent 配置（修改 YAML，热重载）
DELETE /api/agents/:name           删除 Agent（删除 YAML，从 executor 移除，删除 DM 频道）
```

**Agent 记忆文件管理：**

```
GET    /api/agents/:name/memory             列出记忆文件（Markdown 列表）
GET    /api/agents/:name/memory/:filename   读取记忆文件内容
PUT    /api/agents/:name/memory/:filename   创建/更新记忆文件
DELETE /api/agents/:name/memory/:filename   删除记忆文件
```

记忆文件路径：`data/memory/<scope>/` — scope 取决于 Agent 的 `memoryScope` 配置。

**路径安全**：`:filename` 参数必须校验——禁止 `..`、绝对路径、非 `.md` 扩展名。使用 `path.basename()` 并验证结果与原始输入相同。

**Agent Workspace（已有）：**

```
GET    /api/agents/:name/workspace          列出工作文件
GET    /api/agents/:name/workspace/*        读取工作文件
```

### 3.2 Agent 热加载机制

**创建 Agent 时：**
1. 生成 `agents/<name>.yaml`
2. 解析 YAML → 注册到 `agentExecutor`
3. 自动创建 DM 频道 `DM:<name>`
4. 广播 `agent_status` WS 事件

**更新 Agent 时：**
1. 修改 `agents/<name>.yaml`
2. 重新解析 → 更新 `agentExecutor` 中的配置
3. 广播配置变更事件

**删除 Agent 时：**
1. 从 `agentExecutor` 和 `AgentRegistry` 移除（需新增 `AgentRegistry.remove(name)` 方法）
2. 删除 `agents/<name>.yaml`
3. 保留 DM 频道但标记为 archived（在 ChannelMeta 中新增 `archived?: boolean`）——保留对话历史
4. 从所有频道 members 列表中移除
5. 广播 `agent_status` 事件（offline）

### 3.3 前端 — Agent 详情页

**导航方式**：
- 侧边栏 Agent 名字点击 → 进入 Agent 详情页（`/agents/:name`）
- DM 频道点击 → 仍然进入 DM 对话视图（`/channels/:id`）

**页面布局**（`packages/web/src/pages/AgentPage.tsx`）：

```
┌──────────────────────────────────────────────────┐
│ Agent Header: 名称 + 状态点 + model badge        │
├──────────────────────────────────────────────────┤
│ [CHAT] [CONFIG] [MEMORY] [FILES]  ← Tab 导航     │
├──────────────────────────────────────────────────┤
│                                                  │
│  Tab 内容区域                                     │
│                                                  │
└──────────────────────────────────────────────────┘
```

**CHAT Tab：**
- 复用 ChannelPage 的消息组件，指向该 Agent 的 DM 频道
- 如果 DM 频道不存在，提示创建

**CONFIG Tab（`AgentConfigEditor.tsx`）：**
- 表单化编辑 Agent 配置：
  - **NAME**：text input（创建后只读）
  - **DESCRIPTION**：textarea
  - **MODEL**：select（cheap / expensive）
  - **AUTO_UPGRADE**：toggle
  - **TOOLS**：多选 checkbox 列表（从已注册工具列表获取）
  - **MEMORY_SCOPE**：select（global / project / own）
  - **SYSTEM_PROMPT**：大 textarea（等宽字体）
  - **MAX_TOOL_ROUNDS**：number input
  - **MAX_DEPTH**：number input
- 底部 `SAVE CONFIGURATION` 按钮
- 保存时调用 `PUT /api/agents/:name`

**MEMORY Tab（`AgentMemoryManager.tsx`）：**
- 左侧：记忆文件列表（Markdown 文件名 + 大小 + 修改时间）
- 右侧：Markdown 编辑器（纯文本 textarea）
- 操作：新建文件、编辑、删除
- 高亮 `MEMORY.md` 索引文件

**FILES Tab（`AgentWorkspaceViewer.tsx`）：**
- 文件树视图（利用已有 workspace API）
- 点击文件 → 右侧只读预览
- 支持文本文件和 Markdown 渲染

### 3.4 前端 — Create Agent Modal

**入口**：侧边栏 "AGENTS" 标题旁的 `+` 按钮

**弹窗设计**（沿用 Stitch Create Agent Modal 风格）：
- Modal Header: `CREATE NEW AGENT`
- 表单字段：
  - **AGENT_NAME**：text input
  - **DESCRIPTION**：textarea
  - **MODEL**：select（cheap / expensive）
  - **TOOLS**：多选 checkbox
  - **MEMORY_SCOPE**：select
  - **SYSTEM_PROMPT**：textarea
- Footer: `CREATE AGENT` 按钮

**组件**：`packages/web/src/components/modals/CreateAgentModal.tsx`

---

## 数据模型变更总结

### 删除

```typescript
// 从 shared/src/types.ts 删除
interface ConversationMeta { ... }

// 从 shared/src/schemas.ts 删除
const ConversationMetaSchema = ...
```

### 新增

```typescript
// shared/src/types.ts
interface ThreadSummary {
  parentMessage: {
    id: string
    content: string
    sender: { type: "user" | "agent"; name: string }
    createdAt: string
  }
  channelId: string
  channelName: string
  replyCount: number
  lastReplyAt: string
}

// shared/src/schemas.ts
const UpdateChannelSchema = z.object({
  name: z.string().optional(),
  description: z.string().optional(),
  members: z.array(z.string()).optional(),
})

const CreateAgentSchema = z.object({
  name: z.string().regex(/^[a-z][a-z0-9_-]*$/, "Agent 名称只允许小写字母、数字、下划线和连字符，必须以字母开头"),
  description: z.string(),
  model: z.enum(["cheap", "expensive"]),
  autoUpgrade: z.boolean().optional().default(false),
  tools: z.array(z.string()),
  memoryScope: z.enum(["global", "project", "own"]),
  systemPrompt: z.string(),
  maxToolRounds: z.number().optional().default(20),
  maxDepth: z.number().optional().default(5),
})

// 显式定义，避免 .partial() 与 .default() 交互问题
const UpdateAgentSchema = z.object({
  description: z.string().optional(),
  model: z.enum(["cheap", "expensive"]).optional(),
  autoUpgrade: z.boolean().optional(),
  tools: z.array(z.string()).optional(),
  memoryScope: z.enum(["global", "project", "own"]).optional(),
  systemPrompt: z.string().optional(),
  maxToolRounds: z.number().optional(),
  maxDepth: z.number().optional(),
})
```

### 保持不变

- `ChannelMeta`（新增 `archived?: boolean` 可选字段）、`ChannelMessage`、`Task`
- `Message`、`ToolCall`、`ToolResult`、`MessageRole`
- `AgentConfig`（`AgentConfigSchema`）

---

## 新增前端组件清单

```
packages/web/src/
├── components/
│   └── modals/
│       ├── CreateChannelModal.tsx     # Phase 1
│       ├── ChannelSettingsModal.tsx   # Phase 1
│       └── CreateAgentModal.tsx       # Phase 3
├── pages/
│   └── agent/
│       ├── AgentPage.tsx              # Phase 3 - 主页面 + Tab 导航
│       ├── AgentConfigEditor.tsx      # Phase 3 - Config Tab
│       ├── AgentMemoryManager.tsx     # Phase 3 - Memory Tab
│       └── AgentWorkspaceViewer.tsx   # Phase 3 - Files Tab
└── hooks/
    └── useThreads.ts                  # Phase 2
```

---

## 新增/修改后端文件清单

```
packages/server/src/
├── routes/
│   ├── channels.ts          # 修改：新增 PATCH/DELETE 路由
│   ├── agents.ts            # 新建：合并现有 Agent 路由 + CRUD + 记忆管理 API
│   └── threads.ts           # 新建：活跃线程列表 API
├── storage/
│   └── channel.ts           # 修改：新增 update/delete/getThreadSummaries + incrementReplyCount 加锁
├── engine/agent/
│   └── registry.ts          # 修改：新增 remove(name) 方法（注：实际路径可能为 agent/registry.ts，实施时以 codebase 实际路径为准）
├── services/
│   └── agentManager.ts      # 新建：Agent 热加载/更新/删除逻辑
└── bootstrap.ts             # 修改：移除 ConversationStore，注册新路由
```

**删除文件：**
- `packages/server/src/storage/conversation.ts`
- `packages/server/src/routes/agentWorkspace.ts`（合并到 `routes/agents.ts`）

---

## 测试策略

**每个 Phase 独立可测试：**

### Phase 1
- `channel.test.ts`：扩展测试 update/delete 方法
- E2E：创建频道 → 发消息 → 修改成员 → 删除频道

### Phase 2
- `threads.test.ts`：测试 getThreadSummaries 返回正确结果
- 边界：空频道、无线程、多频道跨线程排序

### Phase 3
- `agentManager.test.ts`：测试热加载/更新/删除
- Agent CRUD API 集成测试
- 记忆文件读写测试

---

## 实施顺序

1. **Phase 1**（清理 + 频道管理）
   - Step 1: 清理 ConversationStore 及相关代码
   - Step 2: ChannelStore 新增 update/delete + 路由
   - Step 3: CreateChannelModal 前端组件
   - Step 4: ChannelSettingsModal 前端组件
   - Step 5: MessageInput @自动补全增强

2. **Phase 2**（线程完善）
   - Step 6: 后端 threads API + ChannelStore 增强
   - Step 7: useThreads hook + 侧边栏线程列表
   - Step 8: 线程状态实时同步

3. **Phase 3**（Agent 管理面板）
   - Step 9: Agent CRUD API + 热加载机制
   - Step 10: Agent 记忆文件 API
   - Step 11: AgentPage + Tab 导航
   - Step 12: Config Tab（AgentConfigEditor）
   - Step 13: Memory Tab（AgentMemoryManager）
   - Step 14: Files Tab（AgentWorkspaceViewer）
   - Step 15: CreateAgentModal
