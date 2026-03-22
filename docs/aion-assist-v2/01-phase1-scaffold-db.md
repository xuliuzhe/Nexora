# Phase 1: 项目脚手架 + 数据库

## Chunk 1: 基础设施

---

### Task 1.1: 项目脚手架

**Files:**
- Create: `package.json`
- Create: `electron.vite.config.ts`
- Create: `tsconfig.json`
- Create: `vitest.config.ts`
- Create: `uno.config.ts`
- Create: `src/index.ts`
- Create: `src/preload.ts`
- Create: `src/main/index.ts`
- Create: `src/main/logger.ts`
- Create: `src/renderer/index.html`
- Create: `src/renderer/main.tsx`
- Create: `src/shared/constants.ts`

- [ ] **Step 1: 初始化项目**

```bash
mkdir nexora && cd nexora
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

# 日志（架构师建议：结构化日志）
npm install pino pino-pretty
```

- [ ] **Step 3: 创建结构化日志模块**

```typescript
// src/main/logger.ts
import pino from 'pino'
import path from 'path'
import { app } from 'electron'

export const logger = pino({
  level: process.env.LOG_LEVEL ?? 'info',
  transport: process.env.NODE_ENV === 'development'
    ? { target: 'pino-pretty', options: { colorize: true } }
    : undefined
})

export function createChildLogger(module: string) {
  return logger.child({ module })
}
```

- [ ] **Step 4: 创建 Electron 主入口**

```typescript
// src/index.ts
import { app, BrowserWindow } from 'electron'
import path from 'path'
import { logger } from './main/logger'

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
  logger.info('Main window created')
}

app.whenReady().then(createWindow)
app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit() })
```

- [ ] **Step 5: 创建 Preload 脚本**

```typescript
// src/preload.ts
import { contextBridge, ipcRenderer } from 'electron'

contextBridge.exposeInMainWorld('electronAPI', {
  invoke: (channel: string, ...args: unknown[]) => ipcRenderer.invoke(channel, ...args),
  on: (channel: string, callback: (...args: unknown[]) => void) => {
    const handler = (_event: any, ...args: unknown[]) => callback(...args)
    ipcRenderer.on(channel, handler)
    return () => ipcRenderer.removeListener(channel, handler)  // 返回取消函数
  }
})
```

- [ ] **Step 6: 创建 React 入口**

```tsx
// src/renderer/main.tsx
import { createRoot } from 'react-dom/client'

function App() {
  return <div>灵枢 Nexora Dashboard</div>
}

createRoot(document.getElementById('root')!).render(<App />)
```

- [ ] **Step 7: 配置 electron.vite.config.ts**

参考 AionUi 的配置，设置 main/preload/renderer 三个构建目标。

- [ ] **Step 8: 验证 Electron 启动**

```bash
npx electron-vite dev
```
Expected: Electron 窗口弹出显示 "灵枢 Nexora Dashboard"

- [ ] **Step 9: Commit**

```bash
git init && git add -A
git commit -m "chore: project scaffold - electron + react + typescript + pino logger"
```

---

### Task 1.2: 数据库层（含 FTS5 全文检索）

> **架构师建议整合：** 记忆检索用 SQLite FTS5 替代手动关键词匹配，性能提升 10x+

**Files:**
- Create: `src/main/database/connection.ts`
- Create: `src/main/database/schema.ts`
- Create: `src/main/database/migrations.ts`
- Create: `src/main/database/repositories/userRepo.ts`
- Create: `src/main/database/repositories/userChannelRepo.ts`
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

  it('should support FTS5', () => {
    const db = createDatabase(':memory:')
    // FTS5 是 better-sqlite3 默认编译支持的
    db.exec("CREATE VIRTUAL TABLE test_fts USING fts5(content)")
    db.prepare("INSERT INTO test_fts VALUES ('hello world')").run()
    const row = db.prepare("SELECT * FROM test_fts WHERE test_fts MATCH 'hello'").get()
    expect(row).toBeDefined()
    db.close()
  })
})
```

- [ ] **Step 3: 运行测试验证失败**

```bash
npx vitest run tests/unit/database/connection.test.ts
```
Expected: FAIL（模块不存在）

- [ ] **Step 4: 实现数据库连接**

```typescript
// src/main/database/connection.ts
import Database from 'better-sqlite3'
import { createChildLogger } from '../logger'

const log = createChildLogger('database')

export function createDatabase(dbPath: string): Database.Database {
  const db = new Database(dbPath)
  db.pragma('journal_mode = WAL')
  db.pragma('foreign_keys = ON')
  log.info({ dbPath }, 'Database connected')
  return db
}
```

- [ ] **Step 5: 运行测试验证通过**

```bash
npx vitest run tests/unit/database/connection.test.ts
```
Expected: PASS

- [ ] **Step 6: 定义数据库 Schema（含 FTS5 虚拟表）**

```typescript
// src/main/database/schema.ts
export const SCHEMA_VERSION = 1

export const CREATE_TABLES = `
-- 用户表
CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  token TEXT NOT NULL UNIQUE,
  avatar_url TEXT,
  agent_config TEXT DEFAULT '{}',
  created_at TEXT DEFAULT (datetime('now')),
  updated_at TEXT DEFAULT (datetime('now'))
);

-- 用户渠道绑定表（一个用户可绑定多个渠道）
CREATE TABLE IF NOT EXISTS user_channels (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  channel_name TEXT NOT NULL,        -- 'feishu' | 'telegram' | 'dingtalk' | 'webui'
  channel_user_id TEXT NOT NULL,     -- 渠道内的用户标识(如飞书 open_id)
  metadata TEXT DEFAULT '{}',
  created_at TEXT DEFAULT (datetime('now')),
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  UNIQUE(channel_name, channel_user_id)
);
CREATE INDEX IF NOT EXISTS idx_uc_lookup ON user_channels(channel_name, channel_user_id);

-- 对话表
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

-- 消息表
CREATE TABLE IF NOT EXISTS messages (
  id TEXT PRIMARY KEY,
  conversation_id TEXT NOT NULL,
  role TEXT NOT NULL CHECK(role IN ('user', 'assistant', 'system', 'agent')),
  content TEXT NOT NULL,
  agent_name TEXT,
  metadata TEXT DEFAULT '{}',
  created_at TEXT DEFAULT (datetime('now')),
  FOREIGN KEY (conversation_id) REFERENCES conversations(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_msg_conv ON messages(conversation_id, created_at);

-- 记忆表（实体表）
CREATE TABLE IF NOT EXISTS memories (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  category TEXT NOT NULL CHECK(category IN ('summary', 'preference', 'knowledge', 'experience')),
  content TEXT NOT NULL,
  keywords TEXT DEFAULT '',
  source_conversation_id TEXT,
  importance INTEGER DEFAULT 5,
  access_count INTEGER DEFAULT 0,
  created_at TEXT DEFAULT (datetime('now')),
  updated_at TEXT DEFAULT (datetime('now')),
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_mem_user ON memories(user_id, category);

-- 记忆 FTS5 全文索引（架构师建议）
CREATE VIRTUAL TABLE IF NOT EXISTS memories_fts USING fts5(
  content,
  keywords,
  content_rowid='rowid',
  tokenize='unicode61'
);

-- FTS5 同步触发器：插入/更新/删除记忆时自动同步 FTS 索引
CREATE TRIGGER IF NOT EXISTS memories_ai AFTER INSERT ON memories BEGIN
  INSERT INTO memories_fts(rowid, content, keywords) VALUES (NEW.rowid, NEW.content, NEW.keywords);
END;
CREATE TRIGGER IF NOT EXISTS memories_au AFTER UPDATE ON memories BEGIN
  DELETE FROM memories_fts WHERE rowid = OLD.rowid;
  INSERT INTO memories_fts(rowid, content, keywords) VALUES (NEW.rowid, NEW.content, NEW.keywords);
END;
CREATE TRIGGER IF NOT EXISTS memories_ad AFTER DELETE ON memories BEGIN
  DELETE FROM memories_fts WHERE rowid = OLD.rowid;
END;

-- Agent 配置表
CREATE TABLE IF NOT EXISTS agent_configs (
  id TEXT PRIMARY KEY,
  user_id TEXT,                      -- NULL = 全局预设
  name TEXT NOT NULL,
  description TEXT DEFAULT '',
  system_prompt TEXT NOT NULL,
  capabilities TEXT DEFAULT '[]',
  llm_model TEXT DEFAULT 'default',
  is_active INTEGER DEFAULT 1,
  is_template INTEGER DEFAULT 0,    -- 产品经理建议：Agent 模板
  created_at TEXT DEFAULT (datetime('now')),
  updated_at TEXT DEFAULT (datetime('now')),
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_agent_user ON agent_configs(user_id, is_active);

-- 任务日志表（含 token 用量 — 架构师建议：成本追踪）
CREATE TABLE IF NOT EXISTS task_logs (
  id TEXT PRIMARY KEY,
  conversation_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  agent_name TEXT NOT NULL,
  task_type TEXT NOT NULL,
  input_summary TEXT,
  output_summary TEXT,
  status TEXT DEFAULT 'pending' CHECK(status IN ('pending', 'running', 'completed', 'failed', 'cancelled')),
  duration_ms INTEGER,
  prompt_tokens INTEGER DEFAULT 0,
  completion_tokens INTEGER DEFAULT 0,
  llm_model TEXT,
  created_at TEXT DEFAULT (datetime('now')),
  completed_at TEXT,
  FOREIGN KEY (conversation_id) REFERENCES conversations(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_task_conv ON task_logs(conversation_id, created_at);
CREATE INDEX IF NOT EXISTS idx_task_user ON task_logs(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_task_status ON task_logs(status);

-- Schema 版本
CREATE TABLE IF NOT EXISTS schema_version (
  version INTEGER PRIMARY KEY
);
`
```

- [ ] **Step 7: 实现 migrations.ts**

```typescript
// src/main/database/migrations.ts
import type Database from 'better-sqlite3'
import { CREATE_TABLES, SCHEMA_VERSION } from './schema'
import { createChildLogger } from '../logger'

const log = createChildLogger('migrations')

export function runMigrations(db: Database.Database): void {
  const versionRow = db.prepare(
    "SELECT name FROM sqlite_master WHERE type='table' AND name='schema_version'"
  ).get()

  if (!versionRow) {
    log.info('Initializing database schema v%d', SCHEMA_VERSION)
    db.exec(CREATE_TABLES)
    db.prepare('INSERT INTO schema_version (version) VALUES (?)').run(SCHEMA_VERSION)
    return
  }

  const current = db.prepare('SELECT version FROM schema_version').get() as { version: number } | undefined
  const currentVersion = current?.version ?? 0

  if (currentVersion < SCHEMA_VERSION) {
    log.info('Migrating database from v%d to v%d', currentVersion, SCHEMA_VERSION)
    // 后续增量迁移在这里添加
  }
}
```

- [ ] **Step 8: 实现 userRepo**

```typescript
// src/main/database/repositories/userRepo.ts
import type Database from 'better-sqlite3'
import { randomUUID } from 'crypto'

export interface User {
  id: string
  name: string
  token: string
  avatar_url: string | null
  agent_config: string
  created_at: string
  updated_at: string
}

export function createUserRepo(db: Database.Database) {
  return {
    create(name: string, token: string): User {
      const id = randomUUID()
      db.prepare(
        'INSERT INTO users (id, name, token) VALUES (?, ?, ?)'
      ).run(id, name, token)
      return this.getById(id)!
    },

    getById(id: string): User | undefined {
      return db.prepare('SELECT * FROM users WHERE id = ?').get(id) as User | undefined
    },

    getByToken(token: string): User | undefined {
      return db.prepare('SELECT * FROM users WHERE token = ?').get(token) as User | undefined
    },

    list(): User[] {
      return db.prepare('SELECT * FROM users ORDER BY created_at').all() as User[]
    },

    count(): number {
      const row = db.prepare('SELECT COUNT(*) as cnt FROM users').get() as { cnt: number }
      return row.cnt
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

- [ ] **Step 9: 实现 userChannelRepo（支持多渠道绑定）**

```typescript
// src/main/database/repositories/userChannelRepo.ts
import type Database from 'better-sqlite3'
import { randomUUID } from 'crypto'

export interface UserChannel {
  id: string
  user_id: string
  channel_name: string
  channel_user_id: string
  metadata: string
  created_at: string
}

export function createUserChannelRepo(db: Database.Database) {
  return {
    bind(userId: string, channelName: string, channelUserId: string, metadata = '{}'): UserChannel {
      const id = randomUUID()
      db.prepare(
        'INSERT INTO user_channels (id, user_id, channel_name, channel_user_id, metadata) VALUES (?, ?, ?, ?, ?)'
      ).run(id, userId, channelName, channelUserId, metadata)
      return this.getById(id)!
    },

    getById(id: string): UserChannel | undefined {
      return db.prepare('SELECT * FROM user_channels WHERE id = ?').get(id) as UserChannel | undefined
    },

    getByChannel(channelName: string, channelUserId: string): UserChannel | undefined {
      return db.prepare(
        'SELECT * FROM user_channels WHERE channel_name = ? AND channel_user_id = ?'
      ).get(channelName, channelUserId) as UserChannel | undefined
    },

    getByUserId(userId: string): UserChannel[] {
      return db.prepare('SELECT * FROM user_channels WHERE user_id = ?').all(userId) as UserChannel[]
    },

    unbind(id: string): void {
      db.prepare('DELETE FROM user_channels WHERE id = ?').run(id)
    }
  }
}
```

- [ ] **Step 10: 实现 memoryRepo（含 FTS5 全文搜索）**

```typescript
// src/main/database/repositories/memoryRepo.ts
import type Database from 'better-sqlite3'
import { randomUUID } from 'crypto'

export interface Memory {
  id: string
  user_id: string
  category: string
  content: string
  keywords: string
  source_conversation_id: string | null
  importance: number
  access_count: number
  created_at: string
  updated_at: string
}

export function createMemoryRepo(db: Database.Database) {
  return {
    create(data: {
      userId: string; category: string; content: string;
      keywords: string; importance: number; sourceConversationId?: string
    }): Memory {
      const id = randomUUID()
      db.prepare(`
        INSERT INTO memories (id, user_id, category, content, keywords, importance, source_conversation_id)
        VALUES (?, ?, ?, ?, ?, ?, ?)
      `).run(id, data.userId, data.category, data.content, data.keywords, data.importance, data.sourceConversationId ?? null)
      return this.getById(id)!
    },

    getById(id: string): Memory | undefined {
      return db.prepare('SELECT * FROM memories WHERE id = ?').get(id) as Memory | undefined
    },

    getByUserId(userId: string, category?: string): Memory[] {
      if (category) {
        return db.prepare('SELECT * FROM memories WHERE user_id = ? AND category = ? ORDER BY importance DESC, updated_at DESC')
          .all(userId, category) as Memory[]
      }
      return db.prepare('SELECT * FROM memories WHERE user_id = ? ORDER BY importance DESC, updated_at DESC')
        .all(userId) as Memory[]
    },

    /** FTS5 全文搜索（架构师建议替代手动关键词匹配）*/
    search(userId: string, query: string, limit = 5): Memory[] {
      return db.prepare(`
        SELECT m.* FROM memories m
        JOIN memories_fts fts ON m.rowid = fts.rowid
        WHERE fts.memories_fts MATCH ?
          AND m.user_id = ?
        ORDER BY rank, m.importance DESC
        LIMIT ?
      `).all(query, userId, limit) as Memory[]
    },

    incrementAccess(id: string): void {
      db.prepare('UPDATE memories SET access_count = access_count + 1, updated_at = datetime("now") WHERE id = ?').run(id)
    },

    delete(id: string): void {
      db.prepare('DELETE FROM memories WHERE id = ?').run(id)
    },

    countByUser(userId: string): number {
      const row = db.prepare('SELECT COUNT(*) as cnt FROM memories WHERE user_id = ?').get(userId) as { cnt: number }
      return row.cnt
    }
  }
}
```

- [ ] **Step 11: 实现其余 Repository**

按同样模式实现 conversationRepo、messageRepo、agentConfigRepo、taskLogRepo。
taskLogRepo 额外包含 token 用量字段（prompt_tokens, completion_tokens, llm_model）。

- [ ] **Step 12: 写 userRepo 测试**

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

- [ ] **Step 13: 写 memoryRepo FTS5 测试**

```typescript
// tests/unit/database/memoryRepo.test.ts
import { describe, it, expect, beforeEach } from 'vitest'
import { createDatabase } from '../../../src/main/database/connection'
import { runMigrations } from '../../../src/main/database/migrations'
import { createUserRepo } from '../../../src/main/database/repositories/userRepo'
import { createMemoryRepo } from '../../../src/main/database/repositories/memoryRepo'

describe('MemoryRepo FTS5', () => {
  let db: ReturnType<typeof createDatabase>
  let memoryRepo: ReturnType<typeof createMemoryRepo>
  let userId: string

  beforeEach(() => {
    db = createDatabase(':memory:')
    runMigrations(db)
    const userRepo = createUserRepo(db)
    const user = userRepo.create('Alice', 'tok-1')
    userId = user.id
    memoryRepo = createMemoryRepo(db)
  })

  it('should store and FTS5 search memories', () => {
    memoryRepo.create({
      userId, category: 'knowledge', content: 'React 19 supports server components',
      keywords: 'react,server,components', importance: 8
    })
    memoryRepo.create({
      userId, category: 'experience', content: 'Python pytest is the best testing framework',
      keywords: 'python,pytest,testing', importance: 7
    })

    const results = memoryRepo.search(userId, 'react server')
    expect(results.length).toBeGreaterThan(0)
    expect(results[0].content).toContain('React')
  })

  it('should not return other users memories', () => {
    memoryRepo.create({
      userId, category: 'knowledge', content: 'TypeScript 5.8',
      keywords: 'typescript', importance: 5
    })
    const results = memoryRepo.search('other-user-id', 'typescript')
    expect(results).toHaveLength(0)
  })
})
```

- [ ] **Step 14: 运行全部数据库测试**

```bash
npx vitest run tests/unit/database/
```
Expected: ALL PASS

- [ ] **Step 15: Commit**

```bash
git add -A
git commit -m "feat: database layer - sqlite schema + FTS5 full-text search + repositories"
```
