# AionAssist — 多 Agent 协作 AI 助手平台 实施计划

> **For agentic workers:** REQUIRED: Use superpowers:subagent-driven-development (if subagents available) or superpowers:executing-plans to implement this plan. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 基于 AionUi 技术栈重写一个多用户、多 Agent 协作的 AI 助手桌面平台，部署在 Mac Mini 上，用户通过飞书接入。

**Architecture:** Electron 桌面应用作为管理中心，通过可插拔的 Channel 插件架构接入多种聊天渠道（首期飞书，预留 Telegram/钉钉/WebUI 扩展）。每个用户拥有独立的调度 Agent，调度 Agent 将任务分派给可协作的子 Agent（Worker Thread），每个 Agent 完成后自动总结并写入记忆系统。

**Tech Stack:** Electron 37 + React 19 + TypeScript 5.8 + SQLite (better-sqlite3) + Express 5 + Worker Threads + @larksuiteoapi/node-sdk + OpenAI SDK + Anthropic SDK

---

## 文件结构总览

```
aion-assist/
├── package.json
├── electron.vite.config.ts
├── tsconfig.json
├── vitest.config.ts
├── uno.config.ts
│
├── src/
│   ├── index.ts                          # Electron 主入口
│   ├── preload.ts                        # Preload IPC 桥接
│   │
│   ├── main/                             # 主进程
│   │   ├── index.ts                      # 主进程初始化
│   │   ├── bootstrap.ts                  # 启动流程编排
│   │   ├── tray.ts                       # 系统托盘
│   │   │
│   │   ├── database/                     # 数据库层
│   │   │   ├── connection.ts             # SQLite 连接(WAL)
│   │   │   ├── schema.ts                 # 表结构定义
│   │   │   ├── migrations.ts             # 迁移脚本
│   │   │   ├── repositories/
│   │   │   │   ├── userRepo.ts           # 用户 CRUD
│   │   │   │   ├── conversationRepo.ts   # 对话 CRUD
│   │   │   │   ├── messageRepo.ts        # 消息 CRUD
│   │   │   │   ├── memoryRepo.ts         # 记忆 CRUD
│   │   │   │   ├── agentConfigRepo.ts    # Agent 配置 CRUD
│   │   │   │   └── taskLogRepo.ts        # 任务日志 CRUD
│   │   │   └── index.ts                  # 统一导出
│   │   │
│   │   ├── llm/                          # LLM 客户端层
│   │   │   ├── types.ts                  # 统一请求/响应类型
│   │   │   ├── ClientFactory.ts          # 客户端工厂
│   │   │   ├── RotatingClient.ts         # 多 Key 轮转 + 重试
│   │   │   ├── ClaudeClient.ts           # Claude (网关代理)
│   │   │   ├── CodePlanClient.ts         # 阿里 Code Plan
│   │   │   └── index.ts
│   │   │
│   │   ├── agent/                        # Agent 系统核心
│   │   │   ├── types.ts                  # Agent 类型定义
│   │   │   ├── CoordinatorAgent.ts       # 调度 Agent (每用户一个)
│   │   │   ├── SubAgent.ts              # 子 Agent 基类
│   │   │   ├── AgentRegistry.ts         # Agent 注册表(预设+自定义)
│   │   │   ├── AgentBus.ts             # Agent 间通信总线
│   │   │   ├── TaskDispatcher.ts        # 任务拆分与分派
│   │   │   ├── TaskCollector.ts         # 结果收集与汇总
│   │   │   ├── builtin/                 # 预设子 Agent
│   │   │   │   ├── CodingAgent.ts       # 编码 Agent
│   │   │   │   ├── ResearchAgent.ts     # 调研 Agent
│   │   │   │   ├── FileAgent.ts         # 文件操作 Agent
│   │   │   │   └── SummaryAgent.ts      # 总结 Agent
│   │   │   └── index.ts
│   │   │
│   │   ├── memory/                       # 记忆系统
│   │   │   ├── types.ts                  # 记忆类型定义
│   │   │   ├── ShortTermMemory.ts       # 短期记忆(对话窗口)
│   │   │   ├── LongTermMemory.ts        # 长期记忆(持久化)
│   │   │   ├── MemorySummarizer.ts      # 记忆压缩/归纳
│   │   │   ├── MemoryRetriever.ts       # 记忆检索(关键词+相似度)
│   │   │   └── index.ts
│   │   │
│   │   ├── worker/                       # Worker 线程管理
│   │   │   ├── WorkerProtocol.ts        # 通信协议
│   │   │   ├── WorkerPool.ts            # Worker 池管理
│   │   │   ├── AgentWorker.ts           # Agent Worker 入口
│   │   │   └── index.ts
│   │   │
│   │   ├── channel/                      # 渠道插件架构(可扩展)
│   │   │   ├── types.ts                 # ChannelPlugin/IncomingMessage 接口
│   │   │   ├── ChannelManager.ts        # 通道管理器(注册/启停/路由)
│   │   │   ├── SessionManager.ts        # 会话管理(userId:channelId → Coordinator)
│   │   │   ├── dedup.ts                 # 通用消息去重(TTL 缓存)
│   │   │   ├── plugins/
│   │   │   │   ├── feishu/              # 飞书插件(首期实现)
│   │   │   │   │   ├── FeishuPlugin.ts  # 实现 ChannelPlugin 接口
│   │   │   │   │   ├── FeishuCardBuilder.ts
│   │   │   │   │   └── index.ts
│   │   │   │   ├── telegram/            # Telegram 插件(预留)
│   │   │   │   │   └── TelegramPlugin.ts
│   │   │   │   ├── dingtalk/            # 钉钉插件(预留)
│   │   │   │   │   └── DingtalkPlugin.ts
│   │   │   │   └── webui/              # WebUI 插件(预留)
│   │   │   │       └── WebuiPlugin.ts
│   │   │   └── index.ts
│   │   │
│   │   ├── auth/                         # 认证
│   │   │   ├── tokenAuth.ts             # Token 认证
│   │   │   └── index.ts
│   │   │
│   │   ├── bridge/                       # IPC 桥接层
│   │   │   ├── types.ts                  # IPC API 定义
│   │   │   ├── dashboardBridge.ts       # Dashboard 相关 IPC
│   │   │   ├── agentBridge.ts           # Agent 管理 IPC
│   │   │   ├── memoryBridge.ts          # 记忆系统 IPC
│   │   │   └── index.ts
│   │   │
│   │   └── server/                       # HTTP/WS 服务(可选 WebUI)
│   │       ├── index.ts
│   │       └── routes.ts
│   │
│   ├── renderer/                         # 渲染进程(Dashboard UI)
│   │   ├── index.html
│   │   ├── main.tsx                     # React 入口
│   │   ├── router.tsx                   # 路由
│   │   ├── layout.tsx                   # 主布局
│   │   │
│   │   ├── pages/
│   │   │   ├── dashboard/              # 总览仪表盘
│   │   │   │   └── DashboardPage.tsx
│   │   │   ├── users/                  # 用户管理
│   │   │   │   └── UsersPage.tsx
│   │   │   ├── agents/                 # Agent 配置
│   │   │   │   ├── AgentListPage.tsx
│   │   │   │   └── AgentConfigPage.tsx
│   │   │   ├── conversations/          # 对话监控
│   │   │   │   └── ConversationsPage.tsx
│   │   │   ├── memory/                 # 记忆浏览
│   │   │   │   └── MemoryPage.tsx
│   │   │   ├── logs/                   # 任务日志
│   │   │   │   └── LogsPage.tsx
│   │   │   └── settings/              # 系统设置
│   │   │       └── SettingsPage.tsx
│   │   │
│   │   ├── components/                 # 通用组件
│   │   ├── hooks/                      # 自定义 Hooks
│   │   └── styles/
│   │
│   └── shared/                          # 跨进程共享
│       ├── constants.ts                # 常量
│       ├── agentTypes.ts               # Agent 类型枚举
│       └── ipcChannels.ts             # IPC 频道名定义
│
├── tests/
│   ├── unit/
│   │   ├── llm/
│   │   ├── agent/
│   │   ├── memory/
│   │   └── feishu/
│   └── integration/
│       ├── agent-flow.test.ts
│       └── memory-flow.test.ts
│
└── resources/                           # Electron 资源
    └── icon.png
```

---

## Phase 1: 项目基础与数据库

### Task 1.1: 项目脚手架

**Files:**
- Create: `package.json`
- Create: `electron.vite.config.ts`
- Create: `tsconfig.json`
- Create: `vitest.config.ts`
- Create: `src/index.ts`
- Create: `src/preload.ts`
- Create: `src/main/index.ts`
- Create: `src/renderer/index.html`
- Create: `src/renderer/main.tsx`
- Create: `src/shared/constants.ts`

- [ ] **Step 1: 初始化项目**

```bash
mkdir aion-assist && cd aion-assist
npm init -y
```

- [ ] **Step 2: 安装核心依赖**

```bash
# Electron + 构建
npm install electron electron-vite --save-dev
npm install @electron-toolkit/preload @electron-toolkit/utils

# React
npm install react react-dom react-router
npm install @types/react @types/react-dom --save-dev

# TypeScript + 工具
npm install typescript @types/node --save-dev
npm install vitest --save-dev
npm install prettier eslint --save-dev
```

- [ ] **Step 3: 创建 Electron 主入口**

```typescript
// src/index.ts
import { app, BrowserWindow } from 'electron'
import path from 'path'

let mainWindow: BrowserWindow | null = null

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1200,
    height: 800,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false
    }
  })

  if (process.env.NODE_ENV === 'development') {
    mainWindow.loadURL('http://localhost:5173')
  } else {
    mainWindow.loadFile(path.join(__dirname, '../renderer/index.html'))
  }
}

app.whenReady().then(createWindow)
app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit() })
```

- [ ] **Step 4: 创建 Preload 脚本**

```typescript
// src/preload.ts
import { contextBridge, ipcRenderer } from 'electron'

contextBridge.exposeInMainWorld('electronAPI', {
  invoke: (channel: string, ...args: unknown[]) => ipcRenderer.invoke(channel, ...args),
  on: (channel: string, callback: (...args: unknown[]) => void) => {
    ipcRenderer.on(channel, (_event, ...args) => callback(...args))
  },
  off: (channel: string, callback: (...args: unknown[]) => void) => {
    ipcRenderer.removeListener(channel, callback)
  }
})
```

- [ ] **Step 5: 创建 React 入口**

```tsx
// src/renderer/main.tsx
import { createRoot } from 'react-dom/client'

function App() {
  return <div>AionAssist Dashboard</div>
}

createRoot(document.getElementById('root')!).render(<App />)
```

- [ ] **Step 6: 配置 electron.vite.config.ts**

参考 AionUi 的 `electron.vite.config.ts`，配置 main/preload/renderer 三个构建目标。

- [ ] **Step 7: 验证 Electron 启动**

```bash
npx electron-vite dev
```
Expected: Electron 窗口弹出显示 "AionAssist Dashboard"

- [ ] **Step 8: Commit**

```bash
git init && git add -A
git commit -m "chore: project scaffold - electron + react + typescript"
```

---

### Task 1.2: 数据库层

**Files:**
- Create: `src/main/database/connection.ts`
- Create: `src/main/database/schema.ts`
- Create: `src/main/database/migrations.ts`
- Create: `src/main/database/repositories/userRepo.ts`
- Create: `src/main/database/repositories/conversationRepo.ts`
- Create: `src/main/database/repositories/messageRepo.ts`
- Create: `src/main/database/repositories/memoryRepo.ts`
- Create: `src/main/database/repositories/agentConfigRepo.ts`
- Create: `src/main/database/repositories/taskLogRepo.ts`
- Create: `src/main/database/index.ts`
- Test: `tests/unit/database/`

- [ ] **Step 1: 安装 better-sqlite3**

```bash
npm install better-sqlite3
npm install @types/better-sqlite3 --save-dev
```

- [ ] **Step 2: 写数据库连接测试**

```typescript
// tests/unit/database/connection.test.ts
import { describe, it, expect } from 'vitest'
import { createDatabase } from '../../../src/main/database/connection'

describe('Database Connection', () => {
  it('should create in-memory database', () => {
    const db = createDatabase(':memory:')
    expect(db).toBeDefined()
    db.close()
  })
  it('should enable WAL mode', () => {
    const db = createDatabase(':memory:')
    const result = db.pragma('journal_mode') as { journal_mode: string }[]
    expect(result[0].journal_mode).toBe('wal')
    db.close()
  })
})
```

- [ ] **Step 3: 实现数据库连接**

```typescript
// src/main/database/connection.ts
import Database from 'better-sqlite3'

export function createDatabase(dbPath: string): Database.Database {
  const db = new Database(dbPath)
  db.pragma('journal_mode = WAL')
  db.pragma('foreign_keys = ON')
  return db
}
```

- [ ] **Step 4: 运行测试**

```bash
npx vitest run tests/unit/database/connection.test.ts
```

- [ ] **Step 5: 定义数据库 Schema**

```typescript
// src/main/database/schema.ts
export const SCHEMA_VERSION = 1

export const CREATE_TABLES = `
-- 用户表: 通过各渠道接入的用户
CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  token TEXT NOT NULL UNIQUE,
  avatar_url TEXT,
  agent_config TEXT DEFAULT '{}',   -- JSON: 用户自定义 Agent 配置
  created_at TEXT DEFAULT (datetime('now')),
  updated_at TEXT DEFAULT (datetime('now'))
);

-- 用户渠道绑定表: 一个用户可绑定多个渠道
CREATE TABLE IF NOT EXISTS user_channels (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  channel_name TEXT NOT NULL,        -- 'feishu' | 'telegram' | 'dingtalk' | 'webui'
  channel_user_id TEXT NOT NULL,     -- 渠道内的用户标识(如飞书 open_id)
  metadata TEXT DEFAULT '{}',        -- JSON: 渠道特有的用户信息
  created_at TEXT DEFAULT (datetime('now')),
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  UNIQUE(channel_name, channel_user_id)
);
CREATE INDEX IF NOT EXISTS idx_uc_lookup ON user_channels(channel_name, channel_user_id);

-- 对话表: 每个用户的对话会话
CREATE TABLE IF NOT EXISTS conversations (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  title TEXT DEFAULT '',
  status TEXT DEFAULT 'active' CHECK(status IN ('active', 'archived', 'deleted')),
  created_at TEXT DEFAULT (datetime('now')),
  updated_at TEXT DEFAULT (datetime('now')),
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_conv_user ON conversations(user_id, updated_at DESC);

-- 消息表: 对话中的消息
CREATE TABLE IF NOT EXISTS messages (
  id TEXT PRIMARY KEY,
  conversation_id TEXT NOT NULL,
  role TEXT NOT NULL CHECK(role IN ('user', 'assistant', 'system', 'agent')),
  content TEXT NOT NULL,
  agent_name TEXT,                  -- 哪个 Agent 产生的
  metadata TEXT DEFAULT '{}',       -- JSON: 附加信息
  created_at TEXT DEFAULT (datetime('now')),
  FOREIGN KEY (conversation_id) REFERENCES conversations(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_msg_conv ON messages(conversation_id, created_at);

-- 记忆表: 长期记忆存储
CREATE TABLE IF NOT EXISTS memories (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  category TEXT NOT NULL CHECK(category IN ('summary', 'preference', 'knowledge', 'experience')),
  content TEXT NOT NULL,
  keywords TEXT DEFAULT '',         -- 逗号分隔关键词，用于检索
  source_conversation_id TEXT,
  importance INTEGER DEFAULT 5,     -- 1-10 重要性评分
  access_count INTEGER DEFAULT 0,
  created_at TEXT DEFAULT (datetime('now')),
  updated_at TEXT DEFAULT (datetime('now')),
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_mem_user ON memories(user_id, category);
CREATE INDEX IF NOT EXISTS idx_mem_keywords ON memories(keywords);

-- Agent 配置表: 自定义子 Agent 定义
CREATE TABLE IF NOT EXISTS agent_configs (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  name TEXT NOT NULL,
  description TEXT DEFAULT '',
  system_prompt TEXT NOT NULL,
  capabilities TEXT DEFAULT '[]',   -- JSON: 能力标签列表
  llm_model TEXT DEFAULT 'default', -- 使用哪个 LLM
  is_active INTEGER DEFAULT 1,
  created_at TEXT DEFAULT (datetime('now')),
  updated_at TEXT DEFAULT (datetime('now')),
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_agent_user ON agent_configs(user_id, is_active);

-- 任务日志表: Agent 执行记录
CREATE TABLE IF NOT EXISTS task_logs (
  id TEXT PRIMARY KEY,
  conversation_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  agent_name TEXT NOT NULL,
  task_type TEXT NOT NULL,
  input_summary TEXT,
  output_summary TEXT,
  status TEXT DEFAULT 'pending' CHECK(status IN ('pending', 'running', 'completed', 'failed')),
  duration_ms INTEGER,
  created_at TEXT DEFAULT (datetime('now')),
  completed_at TEXT,
  FOREIGN KEY (conversation_id) REFERENCES conversations(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_task_conv ON task_logs(conversation_id, created_at);
CREATE INDEX IF NOT EXISTS idx_task_user ON task_logs(user_id, created_at DESC);

-- Schema 版本
CREATE TABLE IF NOT EXISTS schema_version (
  version INTEGER PRIMARY KEY
);
`
```

- [ ] **Step 6: 实现 migrations.ts**

```typescript
// src/main/database/migrations.ts
import type Database from 'better-sqlite3'
import { CREATE_TABLES, SCHEMA_VERSION } from './schema'

export function runMigrations(db: Database.Database): void {
  const versionRow = db.prepare(
    "SELECT name FROM sqlite_master WHERE type='table' AND name='schema_version'"
  ).get()

  if (!versionRow) {
    db.exec(CREATE_TABLES)
    db.prepare('INSERT INTO schema_version (version) VALUES (?)').run(SCHEMA_VERSION)
    return
  }

  const current = db.prepare('SELECT version FROM schema_version').get() as { version: number } | undefined
  const currentVersion = current?.version ?? 0

  if (currentVersion < SCHEMA_VERSION) {
    // 后续增量迁移在这里添加
  }
}
```

- [ ] **Step 7: 实现 Repository 层（以 userRepo 为例）**

```typescript
// src/main/database/repositories/userRepo.ts
import type Database from 'better-sqlite3'
import { randomUUID } from 'crypto'

export interface User {
  id: string
  name: string
  feishu_open_id: string | null
  token: string
  avatar_url: string | null
  agent_config: string
  created_at: string
  updated_at: string
}

export function createUserRepo(db: Database.Database) {
  return {
    create(name: string, token: string, feishuOpenId?: string): User {
      const id = randomUUID()
      db.prepare(
        'INSERT INTO users (id, name, token, feishu_open_id) VALUES (?, ?, ?, ?)'
      ).run(id, name, token, feishuOpenId ?? null)
      return this.getById(id)!
    },

    getById(id: string): User | undefined {
      return db.prepare('SELECT * FROM users WHERE id = ?').get(id) as User | undefined
    },

    getByToken(token: string): User | undefined {
      return db.prepare('SELECT * FROM users WHERE token = ?').get(token) as User | undefined
    },

    getByFeishuOpenId(openId: string): User | undefined {
      return db.prepare('SELECT * FROM users WHERE feishu_open_id = ?').get(openId) as User | undefined
    },

    list(): User[] {
      return db.prepare('SELECT * FROM users ORDER BY created_at').all() as User[]
    },

    updateAgentConfig(id: string, config: Record<string, unknown>): void {
      db.prepare('UPDATE users SET agent_config = ?, updated_at = datetime("now") WHERE id = ?')
        .run(JSON.stringify(config), id)
    },

    delete(id: string): void {
      db.prepare('DELETE FROM users WHERE id = ?').run(id)
    }
  }
}
```

- [ ] **Step 8: 写 userRepo 测试**

```typescript
// tests/unit/database/userRepo.test.ts
import { describe, it, expect, beforeEach } from 'vitest'
import { createDatabase } from '../../../src/main/database/connection'
import { runMigrations } from '../../../src/main/database/migrations'
import { createUserRepo } from '../../../src/main/database/repositories/userRepo'

describe('UserRepo', () => {
  let db: ReturnType<typeof createDatabase>
  let repo: ReturnType<typeof createUserRepo>

  beforeEach(() => {
    db = createDatabase(':memory:')
    runMigrations(db)
    repo = createUserRepo(db)
  })

  it('should create and retrieve user', () => {
    const user = repo.create('Alice', 'token-abc')
    expect(user.name).toBe('Alice')
    expect(repo.getByToken('token-abc')).toBeDefined()
  })

  it('should list all users', () => {
    repo.create('Alice', 'token-1')
    repo.create('Bob', 'token-2')
    expect(repo.list()).toHaveLength(2)
  })

  it('should delete user and cascade', () => {
    const user = repo.create('Alice', 'token-1')
    repo.delete(user.id)
    expect(repo.getById(user.id)).toBeUndefined()
  })
})
```

- [ ] **Step 9: 实现其余 Repository（conversationRepo, messageRepo, memoryRepo, agentConfigRepo, taskLogRepo）**

参照 userRepo 模式，每个 Repo 提供 create/getById/list/update/delete 方法。

- [ ] **Step 10: 运行全部数据库测试**

```bash
npx vitest run tests/unit/database/
```

- [ ] **Step 11: Commit**

```bash
git add -A
git commit -m "feat: database layer - sqlite schema + repositories + migrations"
```

---

## Phase 2: LLM 客户端层

### Task 2.1: 统一 LLM 接口

**Files:**
- Create: `src/main/llm/types.ts`
- Create: `src/main/llm/RotatingClient.ts`
- Create: `src/main/llm/ClaudeClient.ts`
- Create: `src/main/llm/CodePlanClient.ts`
- Create: `src/main/llm/ClientFactory.ts`
- Create: `src/main/llm/index.ts`
- Test: `tests/unit/llm/`

- [ ] **Step 1: 定义统一类型**

```typescript
// src/main/llm/types.ts
export interface LLMMessage {
  role: 'system' | 'user' | 'assistant'
  content: string
}

export interface LLMRequest {
  messages: LLMMessage[]
  model?: string
  temperature?: number
  maxTokens?: number
  stream?: boolean
}

export interface LLMResponse {
  content: string
  model: string
  usage: { promptTokens: number; completionTokens: number }
  finishReason: string
}

export interface LLMStreamChunk {
  content: string
  done: boolean
}

export interface LLMClient {
  chat(request: LLMRequest): Promise<LLMResponse>
  chatStream(request: LLMRequest): AsyncIterable<LLMStreamChunk>
}

export interface LLMClientConfig {
  provider: 'claude' | 'codeplan'
  apiKeys: string[]          // 支持多 Key 轮转
  baseUrl: string
  defaultModel: string
  maxRetries?: number
  retryDelay?: number
}
```

- [ ] **Step 2: 实现 RotatingClient 基类**

```typescript
// src/main/llm/RotatingClient.ts
import type { LLMClientConfig } from './types'

export abstract class RotatingClient {
  protected keys: string[]
  protected currentKeyIndex = 0
  protected maxRetries: number
  protected retryDelay: number

  constructor(config: LLMClientConfig) {
    this.keys = config.apiKeys
    this.maxRetries = config.maxRetries ?? 3
    this.retryDelay = config.retryDelay ?? 1000
  }

  protected getKey(): string {
    return this.keys[this.currentKeyIndex % this.keys.length]
  }

  protected rotateKey(): void {
    this.currentKeyIndex = (this.currentKeyIndex + 1) % this.keys.length
  }

  protected isRetryable(statusCode: number): boolean {
    return [401, 429, 503].includes(statusCode) || statusCode >= 500
  }

  protected async withRetry<T>(fn: () => Promise<T>): Promise<T> {
    let lastError: Error | null = null
    for (let attempt = 0; attempt <= this.maxRetries; attempt++) {
      try {
        return await fn()
      } catch (err: any) {
        lastError = err
        const status = err?.status ?? err?.statusCode ?? 0
        if (!this.isRetryable(status)) throw err
        this.rotateKey()
        if (attempt < this.maxRetries) {
          await new Promise(r => setTimeout(r, this.retryDelay * (attempt + 1)))
        }
      }
    }
    throw lastError
  }
}
```

- [ ] **Step 3: 实现 ClaudeClient**

```typescript
// src/main/llm/ClaudeClient.ts
// 通过你的 Claude 网关代理调用 Anthropic API (OpenAI 兼容格式)
import type { LLMClient, LLMRequest, LLMResponse, LLMStreamChunk, LLMClientConfig } from './types'
import { RotatingClient } from './RotatingClient'

export class ClaudeClient extends RotatingClient implements LLMClient {
  private baseUrl: string
  private defaultModel: string

  constructor(config: LLMClientConfig) {
    super(config)
    this.baseUrl = config.baseUrl.replace(/\/$/, '')
    this.defaultModel = config.defaultModel
  }

  async chat(request: LLMRequest): Promise<LLMResponse> {
    return this.withRetry(async () => {
      const res = await fetch(`${this.baseUrl}/v1/chat/completions`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${this.getKey()}`
        },
        body: JSON.stringify({
          model: request.model ?? this.defaultModel,
          messages: request.messages,
          temperature: request.temperature ?? 0.7,
          max_tokens: request.maxTokens ?? 4096,
          stream: false
        })
      })
      if (!res.ok) {
        const err: any = new Error(`Claude API error: ${res.status}`)
        err.status = res.status
        throw err
      }
      const data = await res.json() as any
      return {
        content: data.choices[0].message.content,
        model: data.model,
        usage: {
          promptTokens: data.usage?.prompt_tokens ?? 0,
          completionTokens: data.usage?.completion_tokens ?? 0
        },
        finishReason: data.choices[0].finish_reason
      }
    })
  }

  async *chatStream(request: LLMRequest): AsyncIterable<LLMStreamChunk> {
    const res = await fetch(`${this.baseUrl}/v1/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${this.getKey()}`
      },
      body: JSON.stringify({
        model: request.model ?? this.defaultModel,
        messages: request.messages,
        temperature: request.temperature ?? 0.7,
        max_tokens: request.maxTokens ?? 4096,
        stream: true
      })
    })
    if (!res.ok || !res.body) throw new Error(`Claude stream error: ${res.status}`)

    const reader = res.body.getReader()
    const decoder = new TextDecoder()
    let buffer = ''

    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      buffer += decoder.decode(value, { stream: true })
      const lines = buffer.split('\n')
      buffer = lines.pop() ?? ''
      for (const line of lines) {
        if (!line.startsWith('data: ')) continue
        const payload = line.slice(6).trim()
        if (payload === '[DONE]') { yield { content: '', done: true }; return }
        const chunk = JSON.parse(payload)
        const content = chunk.choices?.[0]?.delta?.content ?? ''
        if (content) yield { content, done: false }
      }
    }
  }
}
```

- [ ] **Step 4: 实现 CodePlanClient（阿里 Code Plan，同样 OpenAI 兼容）**

结构与 ClaudeClient 一致，修改 baseUrl 和 defaultModel 即可。

- [ ] **Step 5: 实现 ClientFactory**

```typescript
// src/main/llm/ClientFactory.ts
import type { LLMClient, LLMClientConfig } from './types'
import { ClaudeClient } from './ClaudeClient'
import { CodePlanClient } from './CodePlanClient'

export function createLLMClient(config: LLMClientConfig): LLMClient {
  switch (config.provider) {
    case 'claude': return new ClaudeClient(config)
    case 'codeplan': return new CodePlanClient(config)
    default: throw new Error(`Unknown provider: ${config.provider}`)
  }
}
```

- [ ] **Step 6: 写测试（mock fetch）**

```typescript
// tests/unit/llm/claude-client.test.ts
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { ClaudeClient } from '../../../src/main/llm/ClaudeClient'

describe('ClaudeClient', () => {
  beforeEach(() => { vi.restoreAllMocks() })

  it('should send chat request and parse response', async () => {
    const mockResponse = {
      choices: [{ message: { content: 'Hello!' }, finish_reason: 'stop' }],
      model: 'claude-3',
      usage: { prompt_tokens: 10, completion_tokens: 5 }
    }
    vi.spyOn(globalThis, 'fetch').mockResolvedValue({
      ok: true, json: async () => mockResponse
    } as Response)

    const client = new ClaudeClient({
      provider: 'claude', apiKeys: ['key1'],
      baseUrl: 'http://gateway:8080', defaultModel: 'claude-3'
    })
    const res = await client.chat({ messages: [{ role: 'user', content: 'Hi' }] })
    expect(res.content).toBe('Hello!')
  })

  it('should retry on 429', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch')
      .mockRejectedValueOnce(Object.assign(new Error('429'), { status: 429 }))
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          choices: [{ message: { content: 'OK' }, finish_reason: 'stop' }],
          model: 'claude-3', usage: {}
        })
      } as Response)

    const client = new ClaudeClient({
      provider: 'claude', apiKeys: ['k1', 'k2'],
      baseUrl: 'http://gw:8080', defaultModel: 'claude-3',
      retryDelay: 10
    })
    const res = await client.chat({ messages: [{ role: 'user', content: 'Hi' }] })
    expect(res.content).toBe('OK')
    expect(fetchSpy).toHaveBeenCalledTimes(2)
  })
})
```

- [ ] **Step 7: 运行测试**

```bash
npx vitest run tests/unit/llm/
```

- [ ] **Step 8: Commit**

```bash
git add -A
git commit -m "feat: LLM client layer - claude + codeplan with rotating keys"
```

---

## Phase 3: Agent 系统核心

### Task 3.1: Agent 类型与基类

**Files:**
- Create: `src/main/agent/types.ts`
- Create: `src/main/agent/SubAgent.ts`
- Create: `src/main/agent/AgentBus.ts`
- Test: `tests/unit/agent/`

- [ ] **Step 1: 定义 Agent 类型**

```typescript
// src/main/agent/types.ts
import type { LLMClient } from '../llm/types'

export interface AgentTask {
  id: string
  type: string
  description: string
  input: Record<string, unknown>
  priority: number
  parentTaskId?: string           // 如果是子任务
  dependsOn?: string[]            // 依赖的其他任务 ID
}

export interface AgentTaskResult {
  taskId: string
  agentName: string
  status: 'completed' | 'failed' | 'needs_collaboration'
  output: string
  summary: string                 // 每次完成后的总结
  artifacts?: Record<string, unknown>
  collaborationRequest?: {        // 需要其他 Agent 协助
    targetAgent: string
    message: string
    context: Record<string, unknown>
  }
  durationMs: number
}

export interface AgentConfig {
  name: string
  description: string
  systemPrompt: string
  capabilities: string[]          // e.g. ['coding', 'file-ops', 'research']
  llmModel?: string
}

export interface AgentContext {
  userId: string
  conversationId: string
  llmClient: LLMClient
  memories: string[]              // 相关记忆片段
}

export type AgentEventType =
  | 'task.started'
  | 'task.progress'
  | 'task.completed'
  | 'task.failed'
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

- [ ] **Step 2: 实现 AgentBus（Agent 间通信总线）**

```typescript
// src/main/agent/AgentBus.ts
import type { AgentEvent, AgentEventType } from './types'
import { EventEmitter } from 'events'

export class AgentBus {
  private emitter = new EventEmitter()

  emit(event: AgentEvent): void {
    this.emitter.emit(event.type, event)
    this.emitter.emit(`agent:${event.agentName}`, event)
    this.emitter.emit(`task:${event.taskId}`, event)
  }

  on(type: AgentEventType | string, handler: (event: AgentEvent) => void): void {
    this.emitter.on(type, handler)
  }

  once(type: string, handler: (event: AgentEvent) => void): void {
    this.emitter.once(type, handler)
  }

  off(type: string, handler: (event: AgentEvent) => void): void {
    this.emitter.off(type, handler)
  }

  /** 等待特定任务完成 */
  waitForTask(taskId: string, timeoutMs = 60_000): Promise<AgentEvent> {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error(`Task ${taskId} timed out`)), timeoutMs)
      const handler = (event: AgentEvent) => {
        if (event.type === 'task.completed' || event.type === 'task.failed') {
          clearTimeout(timer)
          resolve(event)
        }
      }
      this.on(`task:${taskId}`, handler)
    })
  }
}
```

- [ ] **Step 3: 实现 SubAgent 基类**

```typescript
// src/main/agent/SubAgent.ts
import type { AgentConfig, AgentContext, AgentTask, AgentTaskResult, AgentEvent } from './types'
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
      const result = await this.run(task, context)
      this.bus.emit({
        type: 'task.completed', agentName: this.config.name,
        taskId: task.id, data: result, timestamp: Date.now()
      })
      return { ...result, durationMs: Date.now() - startTime }
    } catch (err) {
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
    }
  }

  /** 子类实现具体执行逻辑 */
  protected abstract run(task: AgentTask, context: AgentContext): Promise<AgentTaskResult>

  /** 构建 LLM 消息列表 */
  protected buildMessages(task: AgentTask, context: AgentContext): LLMMessage[] {
    const messages: LLMMessage[] = [
      { role: 'system', content: this.config.systemPrompt }
    ]
    // 注入相关记忆
    if (context.memories.length > 0) {
      messages.push({
        role: 'system',
        content: `相关历史记忆:\n${context.memories.join('\n---\n')}`
      })
    }
    messages.push({ role: 'user', content: task.description })
    return messages
  }

  /** 请求其他 Agent 协作 */
  protected requestCollaboration(taskId: string, targetAgent: string, message: string, ctx: Record<string, unknown>): void {
    this.bus.emit({
      type: 'collaboration.request', agentName: this.config.name,
      taskId, data: { targetAgent, message, context: ctx }, timestamp: Date.now()
    })
  }
}
```

- [ ] **Step 4: 写 AgentBus 测试**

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
git commit -m "feat: agent system - types, SubAgent base class, AgentBus"
```

---

### Task 3.2: 调度 Agent + 任务分派

**Files:**
- Create: `src/main/agent/CoordinatorAgent.ts`
- Create: `src/main/agent/TaskDispatcher.ts`
- Create: `src/main/agent/TaskCollector.ts`
- Create: `src/main/agent/AgentRegistry.ts`
- Create: `src/main/agent/builtin/CodingAgent.ts`
- Create: `src/main/agent/builtin/ResearchAgent.ts`
- Create: `src/main/agent/builtin/FileAgent.ts`
- Create: `src/main/agent/builtin/SummaryAgent.ts`
- Test: `tests/unit/agent/coordinator.test.ts`

- [ ] **Step 1: 实现 AgentRegistry**

```typescript
// src/main/agent/AgentRegistry.ts
import type { AgentConfig } from './types'
import type { AgentBus } from './AgentBus'
import { SubAgent } from './SubAgent'

export class AgentRegistry {
  private agents = new Map<string, SubAgent>()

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

  list(): AgentConfig[] {
    return [...this.agents.values()].map(a => a.config)
  }

  remove(name: string): void {
    this.agents.delete(name)
  }
}
```

- [ ] **Step 2: 实现 TaskDispatcher（核心：LLM 决策拆分任务）**

```typescript
// src/main/agent/TaskDispatcher.ts
import type { AgentTask, AgentContext } from './types'
import type { LLMClient } from '../llm/types'
import type { AgentRegistry } from './AgentRegistry'
import { randomUUID } from 'crypto'

const DISPATCH_SYSTEM_PROMPT = `你是一个任务调度器。用户会给你一个需求，你需要将它拆分成子任务，并分配给合适的 Agent。

可用的 Agent:
{agents}

输出 JSON 格式:
{
  "analysis": "对需求的理解",
  "tasks": [
    {
      "type": "agent名称",
      "description": "具体任务描述",
      "priority": 1-10,
      "dependsOn": []  // 依赖的其他任务序号(从0开始)
    }
  ]
}

规则:
- 尽量将任务拆细，让每个 Agent 专注做一件事
- 标注任务之间的依赖关系
- 如果任务简单，只需一个 Agent 就够了
- priority 数字越大优先级越高`

export class TaskDispatcher {
  constructor(
    private registry: AgentRegistry,
    private llmClient: LLMClient
  ) {}

  async dispatch(userMessage: string, context: AgentContext): Promise<AgentTask[]> {
    const agents = this.registry.list()
    const prompt = DISPATCH_SYSTEM_PROMPT.replace('{agents}',
      agents.map(a => `- ${a.name}: ${a.description} (能力: ${a.capabilities.join(', ')})`).join('\n')
    )

    const response = await this.llmClient.chat({
      messages: [
        { role: 'system', content: prompt },
        { role: 'user', content: userMessage }
      ],
      temperature: 0.3
    })

    const parsed = JSON.parse(this.extractJson(response.content))
    const taskIds: string[] = []

    return parsed.tasks.map((t: any, index: number) => {
      const id = randomUUID()
      taskIds.push(id)
      return {
        id,
        type: t.type,
        description: t.description,
        input: {},
        priority: t.priority,
        dependsOn: (t.dependsOn ?? []).map((i: number) => taskIds[i]).filter(Boolean)
      } satisfies AgentTask
    })
  }

  private extractJson(text: string): string {
    const match = text.match(/\{[\s\S]*\}/)
    return match ? match[0] : '{}'
  }
}
```

- [ ] **Step 3: 实现 TaskCollector（结果收集与汇总）**

```typescript
// src/main/agent/TaskCollector.ts
import type { AgentTaskResult, AgentContext } from './types'
import type { LLMClient } from '../llm/types'

const SUMMARY_PROMPT = `你是一个任务汇总助手。下面是多个 Agent 完成任务的结果，请汇总成一个清晰的回复给用户。

规则:
- 用简洁的中文回复
- 如果有失败的任务，说明原因
- 突出关键结果
- 如果有产出物（代码、文件等），列出来`

export class TaskCollector {
  constructor(private llmClient: LLMClient) {}

  async summarize(results: AgentTaskResult[], context: AgentContext): Promise<string> {
    if (results.length === 1 && results[0].status === 'completed') {
      return results[0].output
    }

    const resultsText = results.map(r =>
      `[${r.agentName}] 状态: ${r.status}\n总结: ${r.summary}\n输出: ${r.output}`
    ).join('\n\n---\n\n')

    const response = await this.llmClient.chat({
      messages: [
        { role: 'system', content: SUMMARY_PROMPT },
        { role: 'user', content: resultsText }
      ],
      temperature: 0.5
    })

    return response.content
  }
}
```

- [ ] **Step 4: 实现 CoordinatorAgent（每用户一个的调度核心）**

```typescript
// src/main/agent/CoordinatorAgent.ts
import type { AgentContext, AgentTask, AgentTaskResult } from './types'
import { AgentBus } from './AgentBus'
import { AgentRegistry } from './AgentRegistry'
import { TaskDispatcher } from './TaskDispatcher'
import { TaskCollector } from './TaskCollector'
import type { LLMClient } from '../llm/types'

export class CoordinatorAgent {
  readonly userId: string
  readonly bus: AgentBus
  readonly registry: AgentRegistry
  private dispatcher: TaskDispatcher
  private collector: TaskCollector

  constructor(userId: string, llmClient: LLMClient) {
    this.userId = userId
    this.bus = new AgentBus()
    this.registry = new AgentRegistry()
    this.dispatcher = new TaskDispatcher(this.registry, llmClient)
    this.collector = new TaskCollector(llmClient)
  }

  async handleMessage(message: string, context: AgentContext): Promise<string> {
    // 1. 拆分任务
    const tasks = await this.dispatcher.dispatch(message, context)

    // 2. 按依赖顺序执行
    const results = await this.executeTasks(tasks, context)

    // 3. 汇总结果
    const summary = await this.collector.summarize(results, context)

    return summary
  }

  private async executeTasks(tasks: AgentTask[], context: AgentContext): Promise<AgentTaskResult[]> {
    const results: AgentTaskResult[] = []
    const completed = new Set<string>()

    // 简单的拓扑排序执行
    while (completed.size < tasks.length) {
      const ready = tasks.filter(t =>
        !completed.has(t.id) &&
        (t.dependsOn ?? []).every(dep => completed.has(dep))
      )

      if (ready.length === 0 && completed.size < tasks.length) {
        throw new Error('Circular dependency detected in tasks')
      }

      // 并行执行没有依赖的任务
      const batchResults = await Promise.all(
        ready.map(task => this.executeTask(task, context))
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

  private async executeTask(task: AgentTask, context: AgentContext): Promise<AgentTaskResult> {
    const agent = this.registry.get(task.type)
    if (!agent) {
      return {
        taskId: task.id, agentName: task.type,
        status: 'failed', output: `未找到 Agent: ${task.type}`,
        summary: `Agent ${task.type} 不存在`, durationMs: 0
      }
    }
    return agent.execute(task, context)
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
    return targetAgent.execute(collabTask, context)
  }
}
```

- [ ] **Step 5: 实现内置子 Agent（CodingAgent 示例）**

```typescript
// src/main/agent/builtin/CodingAgent.ts
import { SubAgent } from '../SubAgent'
import type { AgentTask, AgentTaskResult, AgentContext } from '../types'
import type { AgentBus } from '../AgentBus'

export class CodingAgent extends SubAgent {
  constructor(bus: AgentBus) {
    super({
      name: 'coding',
      description: '编写、修改、审查代码',
      systemPrompt: `你是一个专业的编码助手。你的职责是:
- 编写高质量的代码
- 修改和重构现有代码
- 代码审查和问题分析
完成后请提供简洁的总结。`,
      capabilities: ['coding', 'review', 'refactor']
    }, bus)
  }

  protected async run(task: AgentTask, context: AgentContext): Promise<AgentTaskResult> {
    const messages = this.buildMessages(task, context)
    const response = await context.llmClient.chat({ messages, temperature: 0.3 })

    return {
      taskId: task.id,
      agentName: this.config.name,
      status: 'completed',
      output: response.content,
      summary: `编码任务完成: ${task.description.slice(0, 50)}...`,
      durationMs: 0
    }
  }
}
```

其余 ResearchAgent、FileAgent、SummaryAgent 结构类似，修改 systemPrompt 和 capabilities。

- [ ] **Step 6: 写 CoordinatorAgent 集成测试**

```typescript
// tests/unit/agent/coordinator.test.ts
// Mock LLMClient, 验证:
// - dispatch 拆分任务
// - 按依赖顺序执行
// - 汇总结果
// - 协作请求处理
```

- [ ] **Step 7: 运行测试**

```bash
npx vitest run tests/unit/agent/
```

- [ ] **Step 8: Commit**

```bash
git add -A
git commit -m "feat: agent system - coordinator, dispatcher, collector, builtin agents"
```

---

## Phase 4: 记忆系统

### Task 4.1: 短期记忆 + 长期记忆

**Files:**
- Create: `src/main/memory/types.ts`
- Create: `src/main/memory/ShortTermMemory.ts`
- Create: `src/main/memory/LongTermMemory.ts`
- Create: `src/main/memory/MemorySummarizer.ts`
- Create: `src/main/memory/MemoryRetriever.ts`
- Create: `src/main/memory/index.ts`
- Test: `tests/unit/memory/`

- [ ] **Step 1: 定义记忆类型**

```typescript
// src/main/memory/types.ts
export interface Memory {
  id: string
  userId: string
  category: 'summary' | 'preference' | 'knowledge' | 'experience'
  content: string
  keywords: string[]
  sourceConversationId?: string
  importance: number        // 1-10
  accessCount: number
  createdAt: string
  updatedAt: string
}

export interface MemorySearchResult {
  memory: Memory
  relevance: number         // 0-1 匹配得分
}
```

- [ ] **Step 2: 实现 ShortTermMemory（滑动窗口）**

```typescript
// src/main/memory/ShortTermMemory.ts
import type { LLMMessage } from '../llm/types'

export class ShortTermMemory {
  private messages: LLMMessage[] = []
  private maxTokenEstimate: number

  constructor(maxTokens = 8000) {
    this.maxTokenEstimate = maxTokens
  }

  add(message: LLMMessage): void {
    this.messages.push(message)
    this.trim()
  }

  getMessages(): LLMMessage[] {
    return [...this.messages]
  }

  clear(): void {
    this.messages = []
  }

  private trim(): void {
    // 粗略估算: 1 token ≈ 2 中文字符 ≈ 4 英文字符
    let totalChars = this.messages.reduce((sum, m) => sum + m.content.length, 0)
    while (totalChars > this.maxTokenEstimate * 2 && this.messages.length > 2) {
      const removed = this.messages.shift()!
      totalChars -= removed.content.length
    }
  }
}
```

- [ ] **Step 3: 实现 LongTermMemory（基于 SQLite）**

```typescript
// src/main/memory/LongTermMemory.ts
import type { Memory, MemorySearchResult } from './types'

export class LongTermMemory {
  constructor(private memoryRepo: any /* memoryRepo type */) {}

  async store(memory: Omit<Memory, 'id' | 'accessCount' | 'createdAt' | 'updatedAt'>): Promise<Memory> {
    return this.memoryRepo.create(memory)
  }

  async search(userId: string, query: string, limit = 5): Promise<MemorySearchResult[]> {
    // 基于关键词匹配 + 重要性排序
    const keywords = this.extractKeywords(query)
    const allMemories = this.memoryRepo.getByUserId(userId) as Memory[]

    return allMemories
      .map(memory => ({
        memory,
        relevance: this.calculateRelevance(memory, keywords)
      }))
      .filter(r => r.relevance > 0.1)
      .sort((a, b) => b.relevance - a.relevance)
      .slice(0, limit)
  }

  private extractKeywords(text: string): string[] {
    // 简单分词: 按空格和标点分割，过滤停用词
    return text
      .replace(/[，。！？、；：""''（）\[\]{}]/g, ' ')
      .split(/\s+/)
      .filter(w => w.length > 1)
  }

  private calculateRelevance(memory: Memory, queryKeywords: string[]): number {
    const memKeywords = memory.keywords
    let matchCount = 0
    for (const qk of queryKeywords) {
      if (memKeywords.some(mk => mk.includes(qk) || qk.includes(mk))) {
        matchCount++
      }
      if (memory.content.includes(qk)) matchCount += 0.5
    }
    const keywordScore = queryKeywords.length > 0 ? matchCount / queryKeywords.length : 0
    const importanceScore = memory.importance / 10
    const recencyScore = 1 / (1 + (Date.now() - new Date(memory.updatedAt).getTime()) / 86400000)
    return keywordScore * 0.5 + importanceScore * 0.3 + recencyScore * 0.2
  }
}
```

- [ ] **Step 4: 实现 MemorySummarizer（LLM 驱动的总结与压缩）**

```typescript
// src/main/memory/MemorySummarizer.ts
import type { LLMClient } from '../llm/types'

const SUMMARIZE_PROMPT = `请对以下 Agent 任务结果生成结构化记忆条目。

输出 JSON:
{
  "category": "summary|preference|knowledge|experience",
  "content": "简洁的记忆内容",
  "keywords": ["关键词1", "关键词2"],
  "importance": 1-10
}`

export class MemorySummarizer {
  constructor(private llmClient: LLMClient) {}

  async summarizeTaskResult(agentOutput: string, taskDescription: string): Promise<{
    category: string; content: string; keywords: string[]; importance: number
  }> {
    const response = await this.llmClient.chat({
      messages: [
        { role: 'system', content: SUMMARIZE_PROMPT },
        { role: 'user', content: `任务: ${taskDescription}\n结果: ${agentOutput}` }
      ],
      temperature: 0.3
    })
    const match = response.content.match(/\{[\s\S]*\}/)
    return match ? JSON.parse(match[0]) : {
      category: 'summary', content: agentOutput.slice(0, 200),
      keywords: [], importance: 5
    }
  }

  /** 压缩多条记忆为更精炼的版本 */
  async compressMemories(memories: string[]): Promise<string> {
    const response = await this.llmClient.chat({
      messages: [
        { role: 'system', content: '请将以下多条记忆合并压缩为一条精炼的记忆，保留关键信息:' },
        { role: 'user', content: memories.join('\n---\n') }
      ],
      temperature: 0.3
    })
    return response.content
  }
}
```

- [ ] **Step 5: 实现 MemoryRetriever（检索入口）**

```typescript
// src/main/memory/MemoryRetriever.ts
import type { LongTermMemory } from './LongTermMemory'
import type { ShortTermMemory } from './ShortTermMemory'

export class MemoryRetriever {
  constructor(
    private shortTerm: ShortTermMemory,
    private longTerm: LongTermMemory
  ) {}

  async getRelevantContext(userId: string, query: string): Promise<string[]> {
    // 1. 短期记忆: 当前对话上下文
    const recentMessages = this.shortTerm.getMessages()
      .slice(-5)
      .map(m => `[${m.role}] ${m.content}`)

    // 2. 长期记忆: 检索相关记忆
    const longTermResults = await this.longTerm.search(userId, query, 3)
    const longTermContext = longTermResults.map(r =>
      `[记忆-${r.memory.category}] ${r.memory.content}`
    )

    return [...longTermContext, ...recentMessages]
  }
}
```

- [ ] **Step 6: 写测试**

- [ ] **Step 7: 运行测试**

```bash
npx vitest run tests/unit/memory/
```

- [ ] **Step 8: Commit**

```bash
git add -A
git commit -m "feat: memory system - short/long term, summarizer, retriever"
```

---

## Phase 5: Channel 插件架构 + 飞书接入

### Task 5.1: Channel 抽象层

**Files:**
- Create: `src/main/channel/types.ts`
- Create: `src/main/channel/ChannelManager.ts`
- Create: `src/main/channel/SessionManager.ts`
- Create: `src/main/channel/dedup.ts`
- Create: `src/main/channel/index.ts`
- Create: `src/main/auth/tokenAuth.ts`
- Test: `tests/unit/channel/`

- [ ] **Step 1: 定义 Channel 统一接口**

```typescript
// src/main/channel/types.ts

/** 所有渠道插件必须实现此接口 */
export interface ChannelPlugin {
  /** 插件名称，唯一标识 e.g. 'feishu', 'telegram', 'dingtalk', 'webui' */
  readonly name: string

  /** 初始化插件（传入渠道配置） */
  initialize(config: Record<string, unknown>): Promise<void>

  /** 启动插件（开始接收消息） */
  start(): Promise<void>

  /** 停止插件 */
  stop(): Promise<void>

  /** 发送消息到指定会话 */
  sendMessage(channelUserId: string, content: OutgoingMessage): Promise<void>

  /** 注册入站消息处理器（由 ChannelManager 调用） */
  onMessage(handler: (message: IncomingMessage) => void): void

  /** 插件当前状态 */
  getStatus(): ChannelPluginStatus
}

/** 统一入站消息格式 — 不管哪个渠道进来都转成这个 */
export interface IncomingMessage {
  channelName: string            // 来自哪个渠道
  channelUserId: string          // 渠道内原始用户ID (飞书open_id, telegram chat_id等)
  text: string                   // 消息文本
  messageId: string              // 原始消息ID (用于回复)
  replyToken?: string            // 部分渠道需要 reply token
  metadata: Record<string, unknown>  // 渠道特有的附加信息
}

/** 统一出站消息格式 */
export interface OutgoingMessage {
  type: 'text' | 'markdown' | 'card'
  content: string
  replyToMessageId?: string      // 回复哪条消息
  metadata?: Record<string, unknown>  // 渠道特有的发送选项
}

export type ChannelPluginStatus = 'stopped' | 'initializing' | 'running' | 'error'

/** 渠道配置（存储在系统设置中） */
export interface ChannelConfig {
  name: string
  enabled: boolean
  config: Record<string, unknown>  // 渠道特有配置 (appId, appSecret, botToken 等)
}
```

- [ ] **Step 2: 实现通用消息去重**

```typescript
// src/main/channel/dedup.ts
export class MessageDedup {
  private seen = new Map<string, number>()
  private ttlMs: number
  private cleanupTimer: ReturnType<typeof setInterval>

  constructor(ttlMs = 5 * 60 * 1000) {
    this.ttlMs = ttlMs
    this.cleanupTimer = setInterval(() => this.cleanup(), 60_000)
  }

  isDuplicate(eventId: string): boolean {
    if (this.seen.has(eventId)) return true
    this.seen.set(eventId, Date.now())
    return false
  }

  dispose(): void {
    clearInterval(this.cleanupTimer)
    this.seen.clear()
  }

  private cleanup(): void {
    const now = Date.now()
    for (const [id, ts] of this.seen) {
      if (now - ts > this.ttlMs) this.seen.delete(id)
    }
  }
}
```

- [ ] **Step 3: 实现 SessionManager（渠道会话 → Coordinator 映射）**

```typescript
// src/main/channel/SessionManager.ts
import type { CoordinatorAgent } from '../agent/CoordinatorAgent'
import type { LLMClient } from '../llm/types'

interface Session {
  userId: string
  coordinator: CoordinatorAgent
  lastActivity: number
}

export class SessionManager {
  private sessions = new Map<string, Session>()  // key: `${channelName}:${channelUserId}`
  private staleTimeoutMs: number

  constructor(
    private userChannelRepo: any,
    private coordinatorFactory: (userId: string) => CoordinatorAgent,
    staleTimeoutMs = 24 * 60 * 60 * 1000
  ) {
    this.staleTimeoutMs = staleTimeoutMs
    setInterval(() => this.cleanupStale(), 60 * 60 * 1000)
  }

  /** 根据渠道消息获取对应的 Coordinator，不存在则创建 */
  async getCoordinator(channelName: string, channelUserId: string): Promise<{ userId: string; coordinator: CoordinatorAgent } | null> {
    const sessionKey = `${channelName}:${channelUserId}`

    // 已有活跃 session
    const existing = this.sessions.get(sessionKey)
    if (existing) {
      existing.lastActivity = Date.now()
      return { userId: existing.userId, coordinator: existing.coordinator }
    }

    // 查找用户绑定
    const binding = this.userChannelRepo.getByChannel(channelName, channelUserId)
    if (!binding) return null  // 用户未绑定，认证失败

    // 创建新 session
    const coordinator = this.coordinatorFactory(binding.user_id)
    this.sessions.set(sessionKey, {
      userId: binding.user_id,
      coordinator,
      lastActivity: Date.now()
    })
    return { userId: binding.user_id, coordinator }
  }

  clearSession(channelName: string, channelUserId: string): void {
    this.sessions.delete(`${channelName}:${channelUserId}`)
  }

  private cleanupStale(): void {
    const now = Date.now()
    for (const [key, session] of this.sessions) {
      if (now - session.lastActivity > this.staleTimeoutMs) {
        this.sessions.delete(key)
      }
    }
  }
}
```

- [ ] **Step 4: 实现 ChannelManager（核心路由器）**

```typescript
// src/main/channel/ChannelManager.ts
import type { ChannelPlugin, IncomingMessage, OutgoingMessage, ChannelConfig } from './types'
import type { SessionManager } from './SessionManager'
import type { MemoryRetriever } from '../memory/MemoryRetriever'

export class ChannelManager {
  private plugins = new Map<string, ChannelPlugin>()

  constructor(
    private sessionManager: SessionManager,
    private memoryRetrieverFactory: (userId: string) => MemoryRetriever
  ) {}

  /** 注册渠道插件 */
  registerPlugin(plugin: ChannelPlugin): void {
    this.plugins.set(plugin.name, plugin)
    plugin.onMessage((msg) => this.handleIncoming(msg))
  }

  /** 启动所有已启用的渠道 */
  async startAll(configs: ChannelConfig[]): Promise<void> {
    for (const conf of configs) {
      if (!conf.enabled) continue
      const plugin = this.plugins.get(conf.name)
      if (!plugin) continue
      await plugin.initialize(conf.config)
      await plugin.start()
    }
  }

  /** 停止所有渠道 */
  async stopAll(): Promise<void> {
    for (const plugin of this.plugins.values()) {
      if (plugin.getStatus() === 'running') {
        await plugin.stop()
      }
    }
  }

  /** 获取所有渠道状态 */
  getStatus(): Record<string, string> {
    const status: Record<string, string> = {}
    for (const [name, plugin] of this.plugins) {
      status[name] = plugin.getStatus()
    }
    return status
  }

  /** 统一入站消息处理 */
  private async handleIncoming(msg: IncomingMessage): Promise<void> {
    // 1. 查找用户 session / 认证
    const session = await this.sessionManager.getCoordinator(msg.channelName, msg.channelUserId)
    if (!session) {
      await this.reply(msg, { type: 'text', content: '未授权，请联系管理员绑定账号。' })
      return
    }

    // 2. 获取相关记忆
    const retriever = this.memoryRetrieverFactory(session.userId)
    const memories = await retriever.getRelevantContext(session.userId, msg.text)

    // 3. 回复"处理中"
    await this.reply(msg, { type: 'text', content: '正在处理...' })

    // 4. 调度 Agent 处理
    const context = {
      userId: session.userId,
      conversationId: `${msg.channelName}:${msg.channelUserId}`,
      llmClient: session.coordinator['dispatcher']['llmClient'], // TODO: 更优雅的获取方式
      memories
    }
    const response = await session.coordinator.handleMessage(msg.text, context)

    // 5. 回复结果
    await this.reply(msg, { type: 'text', content: response, replyToMessageId: msg.messageId })
  }

  /** 通过对应渠道插件回复 */
  private async reply(msg: IncomingMessage, content: OutgoingMessage): Promise<void> {
    const plugin = this.plugins.get(msg.channelName)
    if (plugin) {
      await plugin.sendMessage(msg.channelUserId, { ...content, replyToMessageId: msg.messageId })
    }
  }
}
```

- [ ] **Step 5: 实现 Token 认证**

```typescript
// src/main/auth/tokenAuth.ts
import { randomBytes } from 'crypto'

export function generateToken(): string {
  return randomBytes(24).toString('hex')
}
```

- [ ] **Step 6: 写 ChannelManager + SessionManager 测试**

```typescript
// tests/unit/channel/channel-manager.test.ts
import { describe, it, expect, vi } from 'vitest'
// 使用 mock ChannelPlugin 验证:
// - 消息从 plugin → ChannelManager → SessionManager → Coordinator 的完整链路
// - 未认证用户收到拒绝消息
// - 多渠道同时工作互不干扰
```

- [ ] **Step 7: 运行测试**

```bash
npx vitest run tests/unit/channel/
```

- [ ] **Step 8: Commit**

```bash
git add -A
git commit -m "feat: channel plugin architecture - manager, session, dedup, types"
```

---

### Task 5.2: 飞书插件（首个渠道实现）

**Files:**
- Create: `src/main/channel/plugins/feishu/FeishuPlugin.ts`
- Create: `src/main/channel/plugins/feishu/FeishuCardBuilder.ts`
- Create: `src/main/channel/plugins/feishu/index.ts`
- Test: `tests/unit/channel/feishu.test.ts`

- [ ] **Step 1: 安装飞书 SDK**

```bash
npm install @larksuiteoapi/node-sdk
```

- [ ] **Step 2: 实现 FeishuPlugin**

```typescript
// src/main/channel/plugins/feishu/FeishuPlugin.ts
import * as lark from '@larksuiteoapi/node-sdk'
import type { ChannelPlugin, IncomingMessage, OutgoingMessage, ChannelPluginStatus } from '../../types'
import { MessageDedup } from '../../dedup'

export class FeishuPlugin implements ChannelPlugin {
  readonly name = 'feishu'
  private client: lark.Client | null = null
  private wsClient: lark.WSClient | null = null
  private dedup = new MessageDedup()
  private messageHandler: ((msg: IncomingMessage) => void) | null = null
  private status: ChannelPluginStatus = 'stopped'

  async initialize(config: Record<string, unknown>): Promise<void> {
    this.status = 'initializing'
    this.client = new lark.Client({
      appId: config.appId as string,
      appSecret: config.appSecret as string
    })
  }

  onMessage(handler: (msg: IncomingMessage) => void): void {
    this.messageHandler = handler
  }

  async start(): Promise<void> {
    if (!this.client) throw new Error('FeishuPlugin not initialized')

    const eventDispatcher = new lark.EventDispatcher({}).register({
      'im.message.receive_v1': async (data: any) => {
        const eventId = data.event_id ?? data.event?.message?.message_id
        if (!eventId || this.dedup.isDuplicate(eventId)) return

        const msg = data.event?.message
        if (!msg || msg.message_type !== 'text') return

        const openId = data.event?.sender?.sender_id?.open_id
        const content = JSON.parse(msg.content)?.text ?? ''

        if (openId && content && this.messageHandler) {
          this.messageHandler({
            channelName: 'feishu',
            channelUserId: openId,
            text: content.trim(),
            messageId: msg.message_id,
            metadata: { chatId: msg.chat_id }
          })
        }
      }
    })

    this.wsClient = new lark.WSClient({
      appId: (this.client as any).appId,
      appSecret: (this.client as any).appSecret,
      eventDispatcher
    })
    await this.wsClient.start()
    this.status = 'running'
  }

  async sendMessage(channelUserId: string, content: OutgoingMessage): Promise<void> {
    if (!this.client) return

    if (content.replyToMessageId) {
      await this.client.im.message.reply({
        path: { message_id: content.replyToMessageId },
        data: {
          content: this.formatContent(content),
          msg_type: content.type === 'card' ? 'interactive' : 'text'
        }
      })
    } else {
      await this.client.im.message.create({
        data: {
          receive_id: channelUserId,
          content: this.formatContent(content),
          msg_type: content.type === 'card' ? 'interactive' : 'text'
        },
        params: { receive_id_type: 'open_id' }
      })
    }
  }

  async stop(): Promise<void> {
    this.dedup.dispose()
    this.status = 'stopped'
  }

  getStatus(): ChannelPluginStatus {
    return this.status
  }

  private formatContent(content: OutgoingMessage): string {
    if (content.type === 'card') return content.content
    return JSON.stringify({ text: content.content })
  }
}
```

- [ ] **Step 3: 实现 FeishuCardBuilder（交互卡片）**

```typescript
// src/main/channel/plugins/feishu/FeishuCardBuilder.ts
export class FeishuCardBuilder {
  /** 构建进度卡片 */
  static progressCard(title: string, agents: { name: string; status: string }[]): string {
    return JSON.stringify({
      config: { wide_screen_mode: true },
      header: { title: { tag: 'plain_text', content: title } },
      elements: agents.map(a => ({
        tag: 'div',
        text: { tag: 'plain_text', content: `${a.status === 'running' ? '⏳' : '✅'} ${a.name}: ${a.status}` }
      }))
    })
  }

  /** 构建结果卡片 */
  static resultCard(title: string, summary: string): string {
    return JSON.stringify({
      config: { wide_screen_mode: true },
      header: { title: { tag: 'plain_text', content: title } },
      elements: [
        { tag: 'div', text: { tag: 'lark_md', content: summary } }
      ]
    })
  }
}
```

- [ ] **Step 4: 写飞书插件测试（mock SDK）**

- [ ] **Step 5: 运行测试**

```bash
npx vitest run tests/unit/channel/feishu.test.ts
```

- [ ] **Step 6: Commit**

```bash
git add -A
git commit -m "feat: feishu channel plugin - first ChannelPlugin implementation"
```

---

### Task 5.3: （预留）新增渠道只需 3 步

后续扩展 Telegram / 钉钉 / WebUI 时，只需：

1. 创建 `src/main/channel/plugins/<name>/<Name>Plugin.ts`，实现 `ChannelPlugin` 接口
2. 在 `bootstrap.ts` 中 `channelManager.registerPlugin(new XxxPlugin())`
3. 在 Dashboard 设置页添加对应渠道的配置表单

无需修改 ChannelManager、SessionManager 或 Agent 层的任何代码。

---

## Phase 6: Worker 线程管理

### Task 6.1: Worker Pool

**Files:**
- Create: `src/main/worker/WorkerProtocol.ts`
- Create: `src/main/worker/WorkerPool.ts`
- Create: `src/main/worker/AgentWorker.ts`
- Test: `tests/unit/worker/`

- [ ] **Step 1: 定义 Worker 通信协议**

```typescript
// src/main/worker/WorkerProtocol.ts
export interface WorkerMessage {
  type: 'execute' | 'cancel' | 'status'
  taskId: string
  payload: unknown
}

export interface WorkerResponse {
  type: 'result' | 'progress' | 'error'
  taskId: string
  payload: unknown
}
```

- [ ] **Step 2: 实现 WorkerPool（线程池管理）**

管理 Worker Thread 生命周期，限制并发数，任务排队。

- [ ] **Step 3: 实现 AgentWorker（Worker 线程内的 Agent 执行器）**

在 Worker Thread 内接收任务、调用 LLM、返回结果。

- [ ] **Step 4: 写测试**

- [ ] **Step 5: 运行测试**

- [ ] **Step 6: Commit**

```bash
git add -A
git commit -m "feat: worker pool - thread management and agent execution"
```

---

## Phase 7: IPC 桥接 + Dashboard UI

> **设计规范：** 沿用 AionUi 的设计体系 — Arco Design 组件库 + UnoCSS 原子样式 + CSS 变量主题系统

### 设计系统概述

```
组件库:       @arco-design/web-react
样式框架:     UnoCSS (沿用 AionUi 的 uno.config.ts 规则)
主题系统:     CSS 变量，支持深/浅双模式
布局:         侧边栏 250px (可收起 64px) + 内容区
间距体系:     8 / 12 / 16 / 24 / 32 px
字体:         14px 正文，系统字体栈 (PingFang SC / Microsoft YaHei)
圆角:         8px 卡片，4px 按钮/输入框
```

**色彩体系（沿用 AionUi CSS 变量）：**

```css
/* 浅色模式 */
--bg-base: #ffffff;           /* 主背景 */
--bg-1: #f7f8fa;              /* 次级容器 */
--bg-2: #f2f3f5;              /* 三级/hover */
--bg-3: #e5e6eb;              /* 边框/分割线 */
--text-primary: #1d2129;      /* 主文字 */
--text-secondary: #86909c;    /* 辅助文字 */
--color-primary: #165dff;     /* 强调色 */
--color-success: #00b42a;
--color-warning: #ff7d00;
--color-danger: #f53f3f;

/* 深色模式 */
--bg-base: #0e0e0e;
--bg-1: #1a1a1a;
--bg-2: #262626;
--bg-3: #333333;
--text-primary: #e5e5e5;
--text-secondary: #a6a6a6;
--color-primary: #4d9fff;
```

---

### 整体布局结构

```
┌──────────────────────────────────────────────────────────┐
│  ■ AionAssist                        [☀/🌙] [admin]     │  ← Titlebar 36px
├──────────┬───────────────────────────────────────────────┤
│          │                                               │
│  ● 总览  │            内容区域                            │
│  ● 用户  │       (各页面渲染在这里)                        │
│  ● Agent │                                               │
│  ● 对话  │      max-width: 1200px                        │
│  ● 记忆  │      padding: 24px                            │
│  ● 日志  │                                               │
│  ● 设置  │                                               │
│          │                                               │
│  250px   │                                               │
│          │                                               │
├──────────┤                                               │
│ [飞书 ●] │                                               │
│ [调试 ▶] │  ← 侧边栏底部: 渠道状态 + 调试入口            │
└──────────┴───────────────────────────────────────────────┘
```

---

### Task 7.1: IPC 桥接层

**Files:**
- Create: `src/shared/ipcChannels.ts`
- Create: `src/main/bridge/types.ts`
- Create: `src/main/bridge/dashboardBridge.ts`
- Create: `src/main/bridge/agentBridge.ts`
- Create: `src/main/bridge/memoryBridge.ts`
- Create: `src/main/bridge/channelBridge.ts`

- [ ] **Step 1: 定义 IPC 频道**

```typescript
// src/shared/ipcChannels.ts
export const IPC = {
  // Dashboard 总览
  DASHBOARD_STATS: 'dashboard:stats',           // → { onlineUsers, activeTasks, successRate, channelStatus }
  DASHBOARD_ACTIVITY: 'dashboard:activity',     // → 实时活动流 (最近 N 条)

  // 用户管理
  USER_LIST: 'user:list',
  USER_CREATE: 'user:create',                   // ← { name, token? }  → User
  USER_DELETE: 'user:delete',                   // ← { userId }
  USER_BIND_CHANNEL: 'user:bind-channel',       // ← { userId, channelName, channelUserId }
  USER_UNBIND_CHANNEL: 'user:unbind-channel',   // ← { bindingId }
  USER_REGENERATE_TOKEN: 'user:regenerate-token',

  // Agent 配置
  AGENT_LIST: 'agent:list',                     // → 预设 + 自定义 Agent 列表
  AGENT_CONFIG_GET: 'agent:config:get',         // ← { agentId }
  AGENT_CONFIG_CREATE: 'agent:config:create',   // ← AgentConfig
  AGENT_CONFIG_UPDATE: 'agent:config:update',   // ← { agentId, ...changes }
  AGENT_CONFIG_DELETE: 'agent:config:delete',   // ← { agentId }

  // 对话监控
  CONV_LIST: 'conv:list',                       // ← { userId?, status? } → 对话列表
  CONV_MESSAGES: 'conv:messages',               // ← { conversationId } → 消息列表

  // 记忆系统
  MEMORY_LIST: 'memory:list',                   // ← { userId?, category? }
  MEMORY_SEARCH: 'memory:search',               // ← { userId, query }
  MEMORY_DELETE: 'memory:delete',               // ← { memoryId }

  // 任务日志
  LOG_LIST: 'log:list',                         // ← { userId?, agentName?, status?, page, pageSize }

  // 系统设置
  SETTINGS_GET: 'settings:get',                 // → 全量配置
  SETTINGS_UPDATE: 'settings:update',           // ← 部分更新
  SETTINGS_TEST_LLM: 'settings:test-llm',       // ← 测试 LLM 连接
  SETTINGS_TEST_CHANNEL: 'settings:test-channel', // ← 测试渠道连接

  // 渠道管理
  CHANNEL_STATUS: 'channel:status',             // → 各渠道运行状态
  CHANNEL_RESTART: 'channel:restart',           // ← { channelName }

  // 实时事件 (main → renderer，通过 ipcRenderer.on 监听)
  EVENT_AGENT_ACTIVITY: 'event:agent:activity', // Agent 执行活动推送
  EVENT_CHANNEL_STATUS: 'event:channel:status', // 渠道状态变更推送
  EVENT_DEBUG_MESSAGE: 'event:debug:message',   // 调试窗口消息推送
} as const
```

- [ ] **Step 2: 定义 Bridge 类型**

```typescript
// src/main/bridge/types.ts
export interface DashboardStats {
  onlineUsers: number
  totalUsers: number
  activeTasks: number
  completedToday: number
  failedToday: number
  successRate: number
  channels: { name: string; status: string }[]
}

export interface ActivityItem {
  id: string
  timestamp: string
  userName: string
  agentName: string
  taskDescription: string
  status: 'running' | 'completed' | 'failed'
  durationMs?: number
}
```

- [ ] **Step 3: 实现 dashboardBridge**

```typescript
// src/main/bridge/dashboardBridge.ts
import { ipcMain } from 'electron'
import { IPC } from '../../shared/ipcChannels'

export function registerDashboardBridge(deps: BridgeDeps) {
  ipcMain.handle(IPC.DASHBOARD_STATS, async () => {
    const users = deps.userRepo.list()
    const todayLogs = deps.taskLogRepo.getToday()
    const completed = todayLogs.filter(l => l.status === 'completed').length
    const failed = todayLogs.filter(l => l.status === 'failed').length
    return {
      onlineUsers: deps.sessionManager.getActiveCount(),
      totalUsers: users.length,
      activeTasks: todayLogs.filter(l => l.status === 'running').length,
      completedToday: completed,
      failedToday: failed,
      successRate: todayLogs.length > 0 ? Math.round(completed / todayLogs.length * 100) : 100,
      channels: Object.entries(deps.channelManager.getStatus())
        .map(([name, status]) => ({ name, status }))
    }
  })

  ipcMain.handle(IPC.DASHBOARD_ACTIVITY, async (_e, limit = 50) => {
    return deps.taskLogRepo.getRecent(limit)
  })
}
```

- [ ] **Step 4: 实现 agentBridge, memoryBridge, channelBridge**

每个 Bridge 文件注册对应 IPC 频道的 handler，模式与 dashboardBridge 一致。

- [ ] **Step 5: 统一注册入口**

```typescript
// src/main/bridge/index.ts
export function registerAllBridges(deps: BridgeDeps) {
  registerDashboardBridge(deps)
  registerUserBridge(deps)
  registerAgentBridge(deps)
  registerConversationBridge(deps)
  registerMemoryBridge(deps)
  registerLogBridge(deps)
  registerSettingsBridge(deps)
  registerChannelBridge(deps)
}
```

- [ ] **Step 6: Commit**

```bash
git add -A
git commit -m "feat: IPC bridge layer for dashboard communication"
```

---

### Task 7.2: 主题 + 布局骨架

**Files:**
- Create: `src/renderer/styles/themes/base.css`
- Create: `src/renderer/styles/themes/light.css`
- Create: `src/renderer/styles/themes/dark.css`
- Create: `src/renderer/styles/global.css`
- Create: `src/renderer/router.tsx`
- Create: `src/renderer/layout.tsx`
- Create: `src/renderer/sider.tsx`
- Create: `src/renderer/hooks/useIpc.ts`
- Create: `src/renderer/hooks/useTheme.ts`
- Modify: `src/renderer/main.tsx`

- [ ] **Step 1: 安装 UI 依赖**

```bash
npm install @arco-design/web-react @arco-design/web-react/icon
npm install unocss @unocss/preset-uno --save-dev
```

- [ ] **Step 2: 创建主题 CSS 变量**

```css
/* src/renderer/styles/themes/light.css */
:root[data-theme='light'] {
  --bg-base: #ffffff;
  --bg-1: #f7f8fa;
  --bg-2: #f2f3f5;
  --bg-3: #e5e6eb;
  --bg-hover: #f3f4f6;
  --bg-active: #e5e6eb;
  --text-primary: #1d2129;
  --text-secondary: #86909c;
  --text-disabled: #c9cdd4;
  --border-color: #e5e6eb;
  --color-primary: #165dff;
  --color-success: #00b42a;
  --color-warning: #ff7d00;
  --color-danger: #f53f3f;
}

/* src/renderer/styles/themes/dark.css */
:root[data-theme='dark'] {
  --bg-base: #0e0e0e;
  --bg-1: #1a1a1a;
  --bg-2: #262626;
  --bg-3: #333333;
  --bg-hover: #1f1f1f;
  --bg-active: #2d2d2d;
  --text-primary: #e5e5e5;
  --text-secondary: #a6a6a6;
  --text-disabled: #737373;
  --border-color: #333333;
  --color-primary: #4d9fff;
  --color-success: #23c343;
  --color-warning: #ff9a2e;
  --color-danger: #f76560;
}
```

- [ ] **Step 3: 实现 IPC Hook**

```typescript
// src/renderer/hooks/useIpc.ts
import { useCallback, useEffect, useState } from 'react'

/** 调用主进程 IPC 并缓存结果 */
export function useIpc<T>(channel: string, args?: unknown, refreshInterval?: number) {
  const [data, setData] = useState<T | null>(null)
  const [loading, setLoading] = useState(true)

  const refresh = useCallback(async () => {
    setLoading(true)
    const result = await window.electronAPI.invoke(channel, args)
    setData(result as T)
    setLoading(false)
  }, [channel, args])

  useEffect(() => {
    refresh()
    if (refreshInterval) {
      const timer = setInterval(refresh, refreshInterval)
      return () => clearInterval(timer)
    }
  }, [refresh, refreshInterval])

  return { data, loading, refresh }
}

/** 监听主进程推送的实时事件 */
export function useIpcEvent<T>(channel: string, handler: (data: T) => void) {
  useEffect(() => {
    const callback = (...args: unknown[]) => handler(args[0] as T)
    window.electronAPI.on(channel, callback)
    return () => window.electronAPI.off(channel, callback)
  }, [channel, handler])
}
```

- [ ] **Step 4: 实现主布局**

```tsx
// src/renderer/layout.tsx
import { Layout } from '@arco-design/web-react'
import { Outlet } from 'react-router'
import { Sider } from './sider'

export function AppLayout() {
  return (
    <Layout className="h-screen bg-[var(--bg-base)]">
      {/* Titlebar 区域: 36px */}
      <div className="h-9 flex items-center px-4 select-none drag-region
                      border-b border-[var(--border-color)]">
        <span className="font-semibold text-[var(--text-primary)]">AionAssist</span>
      </div>

      <Layout className="flex-1 overflow-hidden">
        {/* 侧边栏: 250px */}
        <Sider />

        {/* 内容区 */}
        <Layout.Content className="flex-1 overflow-auto p-6">
          <div className="max-w-[1200px] mx-auto">
            <Outlet />
          </div>
        </Layout.Content>
      </Layout>
    </Layout>
  )
}
```

- [ ] **Step 5: 实现侧边栏**

```tsx
// src/renderer/sider.tsx
import { Layout } from '@arco-design/web-react'
import { useNavigate, useLocation } from 'react-router'
import { useIpc } from './hooks/useIpc'

const NAV_ITEMS = [
  { key: '/',              icon: '📊', label: '总览' },
  { key: '/users',         icon: '👥', label: '用户' },
  { key: '/agents',        icon: '🤖', label: 'Agent' },
  { key: '/conversations', icon: '💬', label: '对话' },
  { key: '/memory',        icon: '🧠', label: '记忆' },
  { key: '/logs',          icon: '📋', label: '日志' },
  { key: '/settings',      icon: '⚙️', label: '设置' },
]

export function Sider() {
  const navigate = useNavigate()
  const location = useLocation()
  const { data: channelStatus } = useIpc<Record<string, string>>('channel:status', undefined, 10_000)

  return (
    <Layout.Sider width={250}
      className="border-r border-[var(--border-color)] bg-[var(--bg-1)]
                 flex flex-col">

      {/* 导航菜单 */}
      <nav className="flex-1 py-2">
        {NAV_ITEMS.map(item => (
          <div key={item.key}
            onClick={() => navigate(item.key)}
            className={`flex items-center gap-3 px-4 py-2.5 mx-2 rounded-md cursor-pointer
              text-sm transition-colors duration-150
              ${location.pathname === item.key
                ? 'bg-[var(--color-primary)] bg-opacity-10 text-[var(--color-primary)] font-medium'
                : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'
              }`}>
            <span className="text-base">{item.icon}</span>
            <span>{item.label}</span>
          </div>
        ))}
      </nav>

      {/* 底部: 渠道状态 + 调试 */}
      <div className="border-t border-[var(--border-color)] p-3 space-y-2">
        {channelStatus && Object.entries(channelStatus).map(([name, status]) => (
          <div key={name} className="flex items-center gap-2 text-xs text-[var(--text-secondary)]">
            <span className={`w-2 h-2 rounded-full ${status === 'running' ? 'bg-[var(--color-success)]' : 'bg-[var(--color-danger)]'}`} />
            <span className="capitalize">{name}</span>
            <span>{status}</span>
          </div>
        ))}
        <button onClick={() => navigate('/debug')}
          className="w-full text-left px-2 py-1.5 rounded text-xs
                     text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]">
          ▶ 调试 Agent
        </button>
      </div>
    </Layout.Sider>
  )
}
```

- [ ] **Step 6: 实现路由**

```tsx
// src/renderer/router.tsx
import { createBrowserRouter } from 'react-router'
import { AppLayout } from './layout'

export const router = createBrowserRouter([
  {
    element: <AppLayout />,
    children: [
      { index: true,            lazy: () => import('./pages/dashboard/DashboardPage') },
      { path: 'users',          lazy: () => import('./pages/users/UsersPage') },
      { path: 'agents',         lazy: () => import('./pages/agents/AgentListPage') },
      { path: 'agents/:id',     lazy: () => import('./pages/agents/AgentConfigPage') },
      { path: 'conversations',  lazy: () => import('./pages/conversations/ConversationsPage') },
      { path: 'memory',         lazy: () => import('./pages/memory/MemoryPage') },
      { path: 'logs',           lazy: () => import('./pages/logs/LogsPage') },
      { path: 'settings',       lazy: () => import('./pages/settings/SettingsPage') },
      { path: 'debug',          lazy: () => import('./pages/debug/DebugPage') },
    ]
  }
])
```

- [ ] **Step 7: Commit**

```bash
git add -A
git commit -m "feat: dashboard theme + layout skeleton + routing + IPC hooks"
```

---

### Task 7.3: 总览页

**File:** `src/renderer/pages/dashboard/DashboardPage.tsx`

```
┌─────────────────────────────────────────────────────┐
│  总览                                    [刷新]     │
│                                                     │
│  ┌──────────┐ ┌──────────┐ ┌──────────┐ ┌────────┐ │
│  │   3/5    │ │    12    │ │    2     │ │  98%   │ │
│  │ 在线用户 │ │ 已完成   │ │ 进行中   │ │ 成功率 │ │
│  └──────────┘ └──────────┘ └──────────┘ └────────┘ │
│                                                     │
│  ┌─ 实时活动 ──────────────────────────────────┐    │
│  │ 14:32:15  Alice  CodingAgent     ✅ 3.2s    │    │
│  │ 14:31:40  Bob    ResearchAgent   ⏳ 运行中  │    │
│  │ 14:31:02  Alice  FileAgent       ✅ 1.1s    │    │
│  │ 14:30:18  Carol  CodingAgent     ❌ 失败    │    │
│  │ ...                                          │    │
│  └──────────────────────────────────────────────┘    │
│                                                     │
│  ┌─ 渠道状态 ──────┐  ┌─ 今日 Agent 使用分布 ──┐   │
│  │ ● 飞书   运行中 │  │ CodingAgent    ████ 45% │   │
│  │ ○ Telegram 未启 │  │ ResearchAgent  ██   22% │   │
│  │ ○ 钉钉   未启用 │  │ FileAgent      █    15% │   │
│  └─────────────────┘  │ SummaryAgent   █    12% │   │
│                       │ 自定义         ░     6% │   │
│                       └─────────────────────────┘   │
└─────────────────────────────────────────────────────┘
```

- [ ] **Step 1: 实现统计卡片组**

```tsx
// src/renderer/pages/dashboard/DashboardPage.tsx
import { Card, Grid, Tag, Typography } from '@arco-design/web-react'
import { useIpc, useIpcEvent } from '../../hooks/useIpc'
import { IPC } from '../../../shared/ipcChannels'
import type { DashboardStats, ActivityItem } from '../../../main/bridge/types'

const StatCard = ({ value, label, color }: { value: string | number; label: string; color?: string }) => (
  <Card className="text-center" bodyStyle={{ padding: '20px 16px' }}>
    <div className={`text-2xl font-bold ${color ?? 'text-[var(--color-primary)]'}`}>{value}</div>
    <div className="text-xs text-[var(--text-secondary)] mt-1">{label}</div>
  </Card>
)

export function Component() {
  const { data: stats } = useIpc<DashboardStats>(IPC.DASHBOARD_STATS, undefined, 5000)
  const { data: activities } = useIpc<ActivityItem[]>(IPC.DASHBOARD_ACTIVITY, 50, 3000)

  if (!stats) return null

  return (
    <div className="space-y-6">
      <h2 className="text-lg font-semibold text-[var(--text-primary)]">总览</h2>

      {/* 统计卡片 */}
      <Grid.Row gutter={16}>
        <Grid.Col span={6}><StatCard value={`${stats.onlineUsers}/${stats.totalUsers}`} label="在线用户" /></Grid.Col>
        <Grid.Col span={6}><StatCard value={stats.completedToday} label="已完成" color="text-[var(--color-success)]" /></Grid.Col>
        <Grid.Col span={6}><StatCard value={stats.activeTasks} label="进行中" color="text-[var(--color-warning)]" /></Grid.Col>
        <Grid.Col span={6}><StatCard value={`${stats.successRate}%`} label="成功率" /></Grid.Col>
      </Grid.Row>

      {/* 实时活动流 */}
      <Card title="实时活动" className="overflow-hidden">
        <div className="max-h-[400px] overflow-auto">
          {activities?.map(item => (
            <div key={item.id} className="flex items-center gap-3 py-2 border-b border-[var(--bg-2)] last:border-0">
              <span className="text-xs text-[var(--text-disabled)] w-16 shrink-0">
                {new Date(item.timestamp).toLocaleTimeString()}
              </span>
              <span className="text-sm w-16 shrink-0">{item.userName}</span>
              <span className="text-sm text-[var(--text-secondary)] flex-1">{item.agentName}</span>
              <Tag size="small" color={
                item.status === 'completed' ? 'green' : item.status === 'running' ? 'orange' : 'red'
              }>{item.status === 'completed' ? '✅' : item.status === 'running' ? '⏳' : '❌'}</Tag>
              {item.durationMs && <span className="text-xs text-[var(--text-disabled)]">{(item.durationMs/1000).toFixed(1)}s</span>}
            </div>
          ))}
        </div>
      </Card>

      {/* 渠道状态 */}
      <Card title="渠道状态">
        <div className="space-y-2">
          {stats.channels.map(ch => (
            <div key={ch.name} className="flex items-center gap-2">
              <span className={`w-2 h-2 rounded-full ${ch.status === 'running' ? 'bg-[var(--color-success)]' : 'bg-[var(--text-disabled)]'}`} />
              <span className="text-sm capitalize">{ch.name}</span>
              <span className="text-xs text-[var(--text-secondary)]">{ch.status}</span>
            </div>
          ))}
        </div>
      </Card>
    </div>
  )
}
```

- [ ] **Step 2: Commit**

```bash
git add -A
git commit -m "feat: dashboard overview page - stats, activity feed, channel status"
```

---

### Task 7.4: 用户管理页

**File:** `src/renderer/pages/users/UsersPage.tsx`

```
┌─────────────────────────────────────────────────────┐
│  用户管理                              [+ 添加用户] │
│                                                     │
│  ┌─ 用户列表 ──────────────────────────────────┐    │
│  │ 名称    Token          渠道绑定    操作      │    │
│  │ ─────── ───────────── ──────────  ────────  │    │
│  │ Alice   a3f8...1b2c   飞书 ●      [编辑][删]│    │
│  │ Bob     7e2d...9a4f   飞书 ●      [编辑][删]│    │
│  │ Carol   c1b5...3d7e   (未绑定)    [编辑][删]│    │
│  └──────────────────────────────────────────────┘    │
│                                                     │
│  ┌─ 添加用户 (Modal) ──────────────────────────┐    │
│  │ 名称:    [____________]                      │    │
│  │ Token:   [自动生成] [复制]                   │    │
│  │ 绑定渠道: [飞书 ▼]  渠道ID: [____________]   │    │
│  │                           [取消] [确认添加]  │    │
│  └──────────────────────────────────────────────┘    │
└─────────────────────────────────────────────────────┘
```

- [ ] **Step 1: 实现用户列表 + CRUD**

使用 Arco `Table` 展示用户列表，`Modal` + `Form` 处理添加/编辑。
Token 显示前 4 + 后 4 位，中间用 `...` 遮掩，点击复制完整 Token。
渠道绑定状态用 `Tag` 展示，支持添加/解除绑定。

- [ ] **Step 2: Commit**

```bash
git add -A
git commit -m "feat: users management page - list, create, bind channels"
```

---

### Task 7.5: Agent 配置页

**File:** `src/renderer/pages/agents/AgentListPage.tsx` + `AgentConfigPage.tsx`

```
┌─────────────────────────────────────────────────────┐
│  Agent 配置                          [+ 自定义Agent] │
│                                                     │
│  ─── 预设 Agent ─────────────────────────────────── │
│  ┌────────────┐ ┌────────────┐ ┌────────────┐      │
│  │ 🖥 编码    │ │ 🔍 调研    │ │ 📁 文件    │      │
│  │ CodingAgent│ │ ResearchAg │ │ FileAgent  │      │
│  │ coding,    │ │ search,    │ │ file-ops,  │      │
│  │ review     │ │ web        │ │ organize   │      │
│  │     [查看] │ │     [查看] │ │     [查看] │      │
│  └────────────┘ └────────────┘ └────────────┘      │
│                                                     │
│  ─── 自定义 Agent ───────────────────────────────── │
│  ┌────────────┐ ┌────────────┐                      │
│  │ 📊 数据    │ │ ✏️ 文案    │                      │
│  │ DataAgent  │ │ CopyAgent  │                      │
│  │ Bob 创建   │ │ Alice 创建 │                      │
│  │ [编辑][删] │ │ [编辑][删] │                      │
│  └────────────┘ └────────────┘                      │
└─────────────────────────────────────────────────────┘

Agent 编辑页 (AgentConfigPage):
┌─────────────────────────────────────────────────────┐
│  ← 返回    编辑 Agent: DataAgent                    │
│                                                     │
│  名称:       [DataAgent________]                    │
│  描述:       [数据分析和处理___]                     │
│  能力标签:   [data] [analysis] [+]                  │
│  LLM 模型:   [默认 ▼]                               │
│  所属用户:   [Bob ▼]                                 │
│                                                     │
│  System Prompt:                                     │
│  ┌──────────────────────────────────────────────┐   │
│  │ 你是一个数据分析助手。你的职责是:             │   │
│  │ - 分析数据集并提取关键信息                    │   │  ← CodeMirror
│  │ - 生成数据可视化建议                          │   │     Markdown 模式
│  │ - 提供统计分析结果                            │   │
│  │ 完成后请提供简洁的总结。                      │   │
│  └──────────────────────────────────────────────┘   │
│                                                     │
│                            [取消]  [保存]           │
└─────────────────────────────────────────────────────┘
```

- [ ] **Step 1: 实现 Agent 列表（卡片布局）**

预设 Agent 和自定义 Agent 分组展示，使用 Arco `Card` 卡片网格布局。

- [ ] **Step 2: 实现 Agent 配置编辑页**

使用 `Form` + `CodeMirror`（Markdown 模式）编辑 System Prompt。
能力标签用 `Tag` + `Input` 动态添加。

- [ ] **Step 3: Commit**

```bash
git add -A
git commit -m "feat: agent config pages - list with cards, edit with prompt editor"
```

---

### Task 7.6: 对话监控页

**File:** `src/renderer/pages/conversations/ConversationsPage.tsx`

```
┌─────────────────────────────────────────────────────┐
│  对话监控                                           │
│                                                     │
│  用户筛选: [全部 ▼]  状态: [全部 ▼]  [搜索...]     │
│                                                     │
│  ┌─ 对话列表 ────────────────────┬─ 消息详情 ──────┐│
│  │                               │                  ││
│  │ Alice - 帮我写Python脚本      │ [user] 帮我写... ││
│  │   14:32 · 3条消息 · 活跃  ●   │                  ││
│  │                               │ [coordinator]    ││
│  │ Bob - 查找React最佳实践   ←   │  已拆分为2个任务 ││
│  │   14:28 · 5条消息 · 活跃      │                  ││
│  │                               │ [coding] 完成:   ││
│  │ Alice - 整理项目文件          │  def hello()...  ││
│  │   13:15 · 8条消息 · 完成      │                  ││
│  │                               │ [coordinator]    ││
│  │                               │  汇总: 已完成... ││
│  └───────────────────────────────┴──────────────────┘│
└─────────────────────────────────────────────────────┘
```

- [ ] **Step 1: 实现左右分栏布局**

左侧对话列表（`List`），右侧消息详情（`Timeline` 风格，按 Agent 着色）。
消息中 `role=agent` 的按 agentName 用不同颜色 `Tag` 区分。

- [ ] **Step 2: Commit**

```bash
git add -A
git commit -m "feat: conversation monitor page - list + message detail"
```

---

### Task 7.7: 记忆浏览页

**File:** `src/renderer/pages/memory/MemoryPage.tsx`

```
┌─────────────────────────────────────────────────────┐
│  记忆浏览                                           │
│                                                     │
│  [🔍 搜索记忆...]  用户: [全部 ▼]  分类: [全部 ▼]  │
│                                                     │
│  ┌──────────────────────────────────────────────┐   │
│  │ 分类       内容                  重要性  操作 │   │
│  │ ────────── ──────────────────── ──────  ──── │   │
│  │ [经验]     Alice 偏好用 Python   ★★★★     [删]│   │
│  │            开发，pytest 做测试                │   │
│  │ [总结]     编码任务: 完成了登录   ★★★      [删]│   │
│  │            模块的 JWT 认证实现               │   │
│  │ [知识]     项目使用 React 19 +   ★★★★★    [删]│   │
│  │            TypeScript 5.8 技术栈            │   │
│  │ [偏好]     Bob 喜欢详细的代码    ★★        [删]│   │
│  │            注释和文档说明                    │   │
│  └──────────────────────────────────────────────┘   │
│                                                     │
│  共 24 条记忆  ◀ 1 2 3 ▶                            │
└─────────────────────────────────────────────────────┘
```

- [ ] **Step 1: 实现记忆表格 + 搜索 + 筛选**

使用 Arco `Table` + `Input.Search` + `Select` 筛选器。
分类用彩色 `Tag`（summary=蓝, preference=绿, knowledge=紫, experience=橙）。
重要性用星级或数字展示。支持分页。

- [ ] **Step 2: Commit**

```bash
git add -A
git commit -m "feat: memory browser page - search, filter, paginated table"
```

---

### Task 7.8: 日志页

**File:** `src/renderer/pages/logs/LogsPage.tsx`

```
┌─────────────────────────────────────────────────────┐
│  任务日志                                           │
│                                                     │
│  用户: [全部 ▼]  Agent: [全部 ▼]  状态: [全部 ▼]   │
│  时间范围: [今天 ▼]                                  │
│                                                     │
│  ┌──────────────────────────────────────────────┐   │
│  │ 时间     用户   Agent        状态    耗时    │   │
│  │ ──────── ────── ──────────── ─────── ─────── │   │
│  │ 14:32:15 Alice  CodingAgent  ✅完成  3.2s    │   │
│  │ 14:31:40 Bob    ResearchAg.  ⏳运行  -       │   │
│  │ 14:31:02 Alice  FileAgent    ✅完成  1.1s    │   │
│  │ 14:30:18 Carol  CodingAgent  ❌失败  8.7s    │   │
│  └──────────────────────────────────────────────┘   │
│                                                     │
│  ▶ 点击行展开 ──────────────────────────────────    │
│  │ 输入: 帮我重构 auth 模块                     │   │
│  │ 输出: 已完成重构，将认证逻辑拆分为...        │   │
│  │ 总结: 重构 auth 模块，拆分为 3 个独立文件    │   │
│  └──────────────────────────────────────────────┘   │
│                                                     │
│  共 156 条  ◀ 1 2 3 ... 8 ▶                         │
└─────────────────────────────────────────────────────┘
```

- [ ] **Step 1: 实现日志表格 + 可展开行**

使用 Arco `Table` 的 `expandedRowRender` 展示输入/输出/总结详情。
多维度筛选（用户、Agent、状态、时间范围）。

- [ ] **Step 2: Commit**

```bash
git add -A
git commit -m "feat: task logs page - filterable table with expandable details"
```

---

### Task 7.9: 设置页

**File:** `src/renderer/pages/settings/SettingsPage.tsx`

```
┌─────────────────────────────────────────────────────┐
│  系统设置                                           │
│                                                     │
│  [LLM配置]  [渠道配置]  [系统]              ← Tabs  │
│                                                     │
│  ─── LLM 配置 ──────────────────────────────────    │
│                                                     │
│  Claude (网关代理)                                   │
│  ┌──────────────────────────────────────────────┐   │
│  │ 网关地址:   [http://192.168.1.100:8080___]   │   │
│  │ API Key:    [sk-...______] (支持多个,逗号分隔)│   │
│  │ 默认模型:   [claude-3-opus ▼]                │   │
│  │                              [测试连接]       │   │
│  └──────────────────────────────────────────────┘   │
│                                                     │
│  阿里 Code Plan                                     │
│  ┌──────────────────────────────────────────────┐   │
│  │ API 地址:   [https://api.codeplan.aliyun...] │   │
│  │ API Key:    [sk-...______]                   │   │
│  │ 默认模型:   [codeplan-v1 ▼]                  │   │
│  │                              [测试连接]       │   │
│  └──────────────────────────────────────────────┘   │
│                                                     │
│  ─── 渠道配置 (切换tab后) ───────────────────────   │
│  ┌──────────────────────────────────────────────┐   │
│  │ 飞书 Bot                        [启用 ●]    │   │
│  │ App ID:     [cli_xxxxxx________]             │   │
│  │ App Secret: [••••••••••________]             │   │
│  │                     [测试连接] [重启渠道]     │   │
│  └──────────────────────────────────────────────┘   │
│                                                     │
│                                  [保存所有设置]      │
└─────────────────────────────────────────────────────┘
```

- [ ] **Step 1: 实现 Tabs 分组设置**

使用 Arco `Tabs` + `Form` 组织三个配置分组。
"测试连接" 按钮通过 IPC 调用 `SETTINGS_TEST_LLM` / `SETTINGS_TEST_CHANNEL`。

- [ ] **Step 2: Commit**

```bash
git add -A
git commit -m "feat: settings page - LLM config, channel config, system settings"
```

---

### Task 7.10: 调试页

**File:** `src/renderer/pages/debug/DebugPage.tsx`

```
┌─────────────────────────────────────────────────────┐
│  调试 Agent                                         │
│                                                     │
│  模拟用户: [Alice ▼]                                 │
│                                                     │
│  ┌──────────────────────────────────────────────┐   │
│  │                                              │   │
│  │ [user]        帮我写一个 Python 爬虫脚本     │   │
│  │                                              │   │
│  │ [coordinator] 分析需求，拆分为 2 个子任务:   │   │
│  │               1. CodingAgent: 编写爬虫代码   │   │
│  │               2. ResearchAgent: 查找目标网站 │   │
│  │                                              │   │
│  │ [research]    🔍 已查找目标网站结构...       │   │
│  │               找到 API 接口: /api/v1/data    │   │
│  │                                              │   │
│  │ [coding]      ✅ 编写完成:                   │   │
│  │               ```python                      │   │
│  │               import requests                │   │
│  │               def crawl(url): ...            │   │
│  │               ```                            │   │
│  │                                              │   │
│  │ [coordinator] 📋 汇总:                       │   │
│  │               已完成爬虫脚本编写，包含...     │   │
│  │                                              │   │
│  └──────────────────────────────────────────────┘   │
│                                                     │
│  ┌────────────────────────────────────┐  [发送]     │
│  │ 输入测试消息...                    │             │
│  └────────────────────────────────────┘             │
│                                                     │
│  ⏱ 总耗时: 12.3s  📊 任务: 2完成/0失败             │
└─────────────────────────────────────────────────────┘
```

- [ ] **Step 1: 实现调试对话界面**

不是完整聊天 UI，是一个简化的调试面板：
- 顶部选择模拟哪个用户
- 消息流按 agent 角色着色：user=蓝, coordinator=灰, coding=绿, research=紫...
- 底部输入框 + 发送按钮
- 通过 IPC 直接调用 CoordinatorAgent，监听 `EVENT_DEBUG_MESSAGE` 实时推送
- 底部状态栏显示总耗时和任务统计

- [ ] **Step 2: Commit**

```bash
git add -A
git commit -m "feat: debug page - agent testing interface with role-colored messages"
```

---

## Phase 8: 启动流程 + 集成

### Task 8.1: 主进程启动编排

**Files:**
- Create: `src/main/bootstrap.ts`
- Modify: `src/main/index.ts`

- [ ] **Step 1: 实现 bootstrap**

```typescript
// src/main/bootstrap.ts
import { createDatabase } from './database/connection'
import { runMigrations } from './database/migrations'
import { createLLMClient } from './llm/ClientFactory'
import { ChannelManager } from './channel/ChannelManager'
import { SessionManager } from './channel/SessionManager'
import { FeishuPlugin } from './channel/plugins/feishu/FeishuPlugin'
import { CoordinatorAgent } from './agent/CoordinatorAgent'
import { CodingAgent } from './agent/builtin/CodingAgent'
import { ResearchAgent } from './agent/builtin/ResearchAgent'
import { FileAgent } from './agent/builtin/FileAgent'
import { SummaryAgent } from './agent/builtin/SummaryAgent'
import { LongTermMemory } from './memory/LongTermMemory'
import { ShortTermMemory } from './memory/ShortTermMemory'
import { MemoryRetriever } from './memory/MemoryRetriever'
import { MemorySummarizer } from './memory/MemorySummarizer'
import { registerAllBridges } from './bridge'

export async function bootstrap(config: AppConfig) {
  // 1. 数据库
  const db = createDatabase(config.dbPath)
  runMigrations(db)
  const repos = createRepositories(db)

  // 2. LLM 客户端
  const llmClient = createLLMClient(config.llm)

  // 3. 记忆系统工厂
  const memoryRetrieverFactory = (userId: string) => {
    const longTerm = new LongTermMemory(repos.memory)
    const shortTerm = new ShortTermMemory()
    return new MemoryRetriever(shortTerm, longTerm)
  }

  // 4. Coordinator 工厂 (每用户创建一个)
  const coordinatorFactory = (userId: string) => {
    const coordinator = new CoordinatorAgent(userId, llmClient)
    // 注册预设 Agent
    coordinator.registry.register(new CodingAgent(coordinator.bus))
    coordinator.registry.register(new ResearchAgent(coordinator.bus))
    coordinator.registry.register(new FileAgent(coordinator.bus))
    coordinator.registry.register(new SummaryAgent(coordinator.bus))
    // 注册用户自定义 Agent
    const customConfigs = repos.agentConfig.getByUserId(userId)
    for (const conf of customConfigs) {
      // 动态创建子 Agent...
    }
    return coordinator
  }

  // 5. Channel 系统
  const sessionManager = new SessionManager(repos.userChannel, coordinatorFactory)
  const channelManager = new ChannelManager(sessionManager, memoryRetrieverFactory)
  channelManager.registerPlugin(new FeishuPlugin())
  // 后续: channelManager.registerPlugin(new TelegramPlugin())

  // 6. 启动渠道
  await channelManager.startAll(config.channels)

  // 7. IPC Bridge
  registerAllBridges({ ...repos, sessionManager, channelManager })

  console.log('AionAssist started successfully')
  return { db, channelManager, sessionManager }
}
```

- [ ] **Step 2: 集成测试**

- [ ] **Step 3: Commit**

```bash
git add -A
git commit -m "feat: bootstrap - startup orchestration with channel plugin system"
```

---

## Phase 9: 部署

### Task 9.1: Mac Mini 部署配置

- [ ] **Step 1: 配置 electron-builder**

```yaml
# electron-builder.yml
appId: com.aionassist.app
productName: AionAssist
mac:
  target: dmg
  category: public.app-category.developer-tools
```

- [ ] **Step 2: 构建**

```bash
npm run build
```

- [ ] **Step 3: 配置开机自启（Mac Mini）**

```bash
# 创建 LaunchAgent plist
```

- [ ] **Step 4: 最终 Commit**

```bash
git add -A
git commit -m "feat: deployment config for mac mini"
```

---

## 实施顺序与依赖

```
Phase 1: 项目基础 + 数据库  ──→ (无依赖，最先)
Phase 2: LLM 客户端层       ──→ (无依赖，可与 Phase 1 并行)
Phase 3: Agent 系统核心      ──→ (依赖 Phase 2)
Phase 4: 记忆系统           ──→ (依赖 Phase 1 数据库)
Phase 5: Channel 插件架构    ──→ (依赖 Phase 1, 3, 4)
  ├── 5.1 Channel 抽象层    ──→ (接口定义，不依赖具体渠道)
  ├── 5.2 飞书插件          ──→ (首个渠道实现)
  └── 5.3 (预留) 新渠道     ──→ (实现 ChannelPlugin 接口即可)
Phase 6: Worker 线程        ──→ (依赖 Phase 3)
Phase 7: IPC + Dashboard    ──→ (依赖 Phase 1)
Phase 8: 集成启动           ──→ (依赖全部)
Phase 9: 部署               ──→ (依赖 Phase 8)
```

```
Timeline 预估:
Phase 1-2: 可并行    ████████
Phase 3:             ████████████
Phase 4:                 ████████
Phase 5:                     ████████
Phase 6:                 ████████
Phase 7:             ████████████
Phase 8:                         ████
Phase 9:                             ██
```
