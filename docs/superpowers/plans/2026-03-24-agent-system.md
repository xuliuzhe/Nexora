# Agent 系统实施计划

> **For agentic workers:** REQUIRED: Use superpowers:subagent-driven-development (if subagents available) or superpowers:executing-plans to implement this plan. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Agent 系统从固定三层架构扁平化为用户可自由创建/配置的结构，每个 Agent 有独立聊天室和 LLM/Skill/Tool 配置。

**Architecture:** 新建 `agents` 表取代 `agent_configs`，chat_rooms 增加 agent_id 列，ChatService 内部根据 agent_id 路由，agentLayer 全局替换为 role，前端重构 Agent 管理 UI。

**Tech Stack:** TypeScript, better-sqlite3, Electron IPC/safeStorage, React 19, Arco Design, SWR

**Spec:** `docs/superpowers/specs/2026-03-24-agent-skill-log-redesign.md` Section 3

**依赖:** Plan 1（schema v5）和 Plan 2（schema v6）必须先落地

---

## File Structure

### 新建文件
- `src/main/database/repositories/agentRepo.ts` — Agent 仓储（取代 agentConfigRepo）
- `src/main/database/repositories/agentSkillRepo.ts` — Agent-Skill 绑定仓储
- `tests/unit/agent/agentRepo.test.ts`
- `tests/unit/agent/agentSkillRepo.test.ts`

### 修改文件
- `src/main/database/schema.ts` — SCHEMA_VERSION 升至 7，新增 agents 表 DDL
- `src/main/database/migrations.ts` — v6→v7 迁移（agent_configs 数据迁移 + chat_rooms agent_id 列）
- `src/shared/ipcChannels.ts` — 新增 AGENT_SKILLS_* 通道，更新 AgentActivityEvent 类型
- `src/main/bridge/agentBridge.ts` — 适配新 agents 表，新增 skill 绑定接口
- `src/main/chat/ChatService.ts` — 添加 agent_id 路由逻辑
- `src/main/bootstrap.ts` — 注册新仓储
- `src/renderer/pages/agents/AgentConfigPage.tsx` — 重构（LLM/Skill/Tool 配置）
- `src/renderer/router.tsx` — 更新路由

---

## Chunk 1: 数据库层

### Task 1: Schema 和迁移

**Files:**
- Modify: `src/main/database/schema.ts`
- Modify: `src/main/database/migrations.ts`

- [ ] **Step 1: 更新 schema.ts**

SCHEMA_VERSION 改为 7。在 CREATE_TABLES 末尾追加：

```sql
CREATE TABLE IF NOT EXISTS agents (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  display_name TEXT NOT NULL,
  avatar TEXT,
  description TEXT,
  system_prompt TEXT NOT NULL,
  llm_provider TEXT,
  llm_model TEXT,
  llm_api_key_encrypted TEXT,
  llm_base_url TEXT,
  allowed_tools TEXT DEFAULT '[]',
  execution TEXT DEFAULT 'main',
  max_tool_rounds INTEGER DEFAULT 20,
  timeout_ms INTEGER DEFAULT 300000,
  role TEXT DEFAULT 'executor',
  is_template INTEGER DEFAULT 0,
  is_active INTEGER DEFAULT 1,
  created_by TEXT,
  workspace_id TEXT,
  created_at INTEGER DEFAULT (unixepoch()),
  updated_at INTEGER DEFAULT (unixepoch()),
  FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL,
  FOREIGN KEY (workspace_id) REFERENCES workspaces(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_agents_ws ON agents(workspace_id);
CREATE INDEX IF NOT EXISTS idx_agents_role ON agents(role);
```

- [ ] **Step 2: 新增 migrateV6ToV7**

```typescript
function migrateV6ToV7(db: Database.Database): void {
  const log = createChildLogger('migrations')
  log.info('Running migration v6 → v7: Agent system flattening')

  const migrate = db.transaction(() => {
    // 1. 创建 agents 表
    db.exec(`CREATE TABLE IF NOT EXISTS agents (
      id TEXT PRIMARY KEY, name TEXT NOT NULL, display_name TEXT NOT NULL,
      avatar TEXT, description TEXT, system_prompt TEXT NOT NULL,
      llm_provider TEXT, llm_model TEXT, llm_api_key_encrypted TEXT, llm_base_url TEXT,
      allowed_tools TEXT DEFAULT '[]', execution TEXT DEFAULT 'main',
      max_tool_rounds INTEGER DEFAULT 20, timeout_ms INTEGER DEFAULT 300000,
      role TEXT DEFAULT 'executor', is_template INTEGER DEFAULT 0,
      is_active INTEGER DEFAULT 1, created_by TEXT, workspace_id TEXT,
      created_at INTEGER DEFAULT (unixepoch()), updated_at INTEGER DEFAULT (unixepoch()),
      FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL,
      FOREIGN KEY (workspace_id) REFERENCES workspaces(id) ON DELETE CASCADE
    )`)
    db.exec(`CREATE INDEX IF NOT EXISTS idx_agents_ws ON agents(workspace_id)`)
    db.exec(`CREATE INDEX IF NOT EXISTS idx_agents_role ON agents(role)`)

    // 2. 从 agent_configs 迁移数据
    const oldConfigs = db.prepare('SELECT * FROM agent_configs').all() as any[]
    const insertAgent = db.prepare(`INSERT INTO agents
      (id, name, display_name, description, system_prompt, llm_model,
       allowed_tools, is_active, is_template, created_by, workspace_id, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)

    for (const cfg of oldConfigs) {
      // capabilities → allowed_tools 映射
      let allowedTools: string[] = []
      try {
        const caps = JSON.parse(cfg.capabilities || '[]')
        if (caps.includes('coding')) allowedTools.push('run_command', 'file_operation')
        if (caps.includes('research')) allowedTools.push('http_request')
      } catch { /* ignore parse error */ }

      const createdAt = cfg.created_at ? Math.floor(new Date(cfg.created_at).getTime() / 1000) : Math.floor(Date.now() / 1000)
      const updatedAt = cfg.updated_at ? Math.floor(new Date(cfg.updated_at).getTime() / 1000) : createdAt

      insertAgent.run(
        cfg.id, cfg.name, cfg.name, // display_name defaults to name
        cfg.description, cfg.system_prompt, cfg.llm_model,
        JSON.stringify([...new Set(allowedTools)]),
        cfg.is_active, cfg.is_template ?? 0,
        cfg.user_id, cfg.workspace_id,
        createdAt, updatedAt
      )
    }

    // 3. chat_rooms 添加 agent_id 列
    db.exec(`ALTER TABLE chat_rooms ADD COLUMN agent_id TEXT REFERENCES agents(id)`)

    // 4. 更新 agent_skills FK（从 agent_configs 改为 agents）
    // SQLite 不支持 ALTER FK，但数据已迁移，新表 FK 已正确

    // 5. 重命名旧表
    db.exec(`ALTER TABLE agent_configs RENAME TO _legacy_agent_configs`)

    db.prepare('UPDATE schema_version SET version = 7').run()
  })

  migrate()
  log.info('Migration v6 → v7 completed')
}
```

在 `runMigrations` 中添加：`if (currentVersion < 7) migrateV6ToV7(db)`

- [ ] **Step 3: typecheck**

Run: `npx tsc --noEmit -p tsconfig.node.json`

- [ ] **Step 4: Commit**

```bash
git add src/main/database/schema.ts src/main/database/migrations.ts
git commit -m "feat(agent): add agents table and v6→v7 migration"
```

---

### Task 2: Agent 仓储

**Files:**
- Create: `src/main/database/repositories/agentRepo.ts`
- Create: `tests/unit/agent/agentRepo.test.ts`

- [ ] **Step 1: 写失败测试**

```typescript
// tests/unit/agent/agentRepo.test.ts
import { describe, it, expect, beforeEach } from 'vitest'
import Database from 'better-sqlite3'
import { createAgentRepo, type AgentRow } from '@main/database/repositories/agentRepo'

function createTestDb(): Database.Database {
  const db = new Database(':memory:')
  db.exec(`CREATE TABLE agents (
    id TEXT PRIMARY KEY, name TEXT NOT NULL, display_name TEXT NOT NULL,
    avatar TEXT, description TEXT, system_prompt TEXT NOT NULL,
    llm_provider TEXT, llm_model TEXT, llm_api_key_encrypted TEXT, llm_base_url TEXT,
    allowed_tools TEXT DEFAULT '[]', execution TEXT DEFAULT 'main',
    max_tool_rounds INTEGER DEFAULT 20, timeout_ms INTEGER DEFAULT 300000,
    role TEXT DEFAULT 'executor', is_template INTEGER DEFAULT 0,
    is_active INTEGER DEFAULT 1, created_by TEXT, workspace_id TEXT,
    created_at INTEGER DEFAULT (unixepoch()), updated_at INTEGER DEFAULT (unixepoch())
  )`)
  return db
}

describe('agentRepo', () => {
  let db: Database.Database
  let repo: ReturnType<typeof createAgentRepo>

  beforeEach(() => { db = createTestDb(); repo = createAgentRepo(db) })

  it('should create and retrieve an agent', () => {
    const agent = repo.create({
      name: 'coder', displayName: '编码员', systemPrompt: 'You are a coder',
      role: 'executor',
    })
    expect(agent.name).toBe('coder')
    expect(agent.display_name).toBe('编码员')
    expect(agent.role).toBe('executor')
    expect(repo.getById(agent.id)).toBeDefined()
  })

  it('should list active agents by workspace', () => {
    repo.create({ name: 'a1', displayName: 'A1', systemPrompt: 'p', workspaceId: 'ws1' })
    repo.create({ name: 'a2', displayName: 'A2', systemPrompt: 'p', workspaceId: 'ws1', isActive: false })
    repo.create({ name: 'a3', displayName: 'A3', systemPrompt: 'p', workspaceId: 'ws2' })

    const active = repo.listActive('ws1')
    expect(active).toHaveLength(1)
    expect(active[0].name).toBe('a1')
  })

  it('should update agent fields', () => {
    const agent = repo.create({ name: 'test', displayName: 'T', systemPrompt: 'p' })
    repo.update(agent.id, { displayName: 'Updated', allowedTools: ['run_command'] })
    const updated = repo.getById(agent.id)!
    expect(updated.display_name).toBe('Updated')
    expect(JSON.parse(updated.allowed_tools)).toEqual(['run_command'])
  })

  it('should delete an agent', () => {
    const agent = repo.create({ name: 'del', displayName: 'D', systemPrompt: 'p' })
    repo.deleteById(agent.id)
    expect(repo.getById(agent.id)).toBeUndefined()
  })
})
```

- [ ] **Step 2: 运行确认失败**

Run: `npx vitest run tests/unit/agent/agentRepo.test.ts`

- [ ] **Step 3: 实现 agentRepo.ts**

```typescript
// src/main/database/repositories/agentRepo.ts
import type Database from 'better-sqlite3'
import { randomUUID } from 'crypto'

export interface AgentRow {
  id: string; name: string; display_name: string; avatar: string | null
  description: string | null; system_prompt: string
  llm_provider: string | null; llm_model: string | null
  llm_api_key_encrypted: string | null; llm_base_url: string | null
  allowed_tools: string; execution: string
  max_tool_rounds: number; timeout_ms: number
  role: string; is_template: number; is_active: number
  created_by: string | null; workspace_id: string | null
  created_at: number; updated_at: number
}

interface CreateAgentData {
  name: string; displayName: string; systemPrompt: string
  avatar?: string; description?: string; role?: string
  llmProvider?: string; llmModel?: string; llmBaseUrl?: string
  allowedTools?: string[]; execution?: string
  maxToolRounds?: number; timeoutMs?: number
  isTemplate?: boolean; isActive?: boolean
  createdBy?: string; workspaceId?: string
}

export function createAgentRepo(db: Database.Database) {
  return {
    create(data: CreateAgentData): AgentRow {
      const id = randomUUID()
      db.prepare(`INSERT INTO agents
        (id, name, display_name, avatar, description, system_prompt,
         llm_provider, llm_model, llm_base_url, allowed_tools, execution,
         max_tool_rounds, timeout_ms, role, is_template, is_active,
         created_by, workspace_id)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
        .run(id, data.name, data.displayName, data.avatar ?? null,
          data.description ?? null, data.systemPrompt,
          data.llmProvider ?? null, data.llmModel ?? null, data.llmBaseUrl ?? null,
          JSON.stringify(data.allowedTools ?? []), data.execution ?? 'main',
          data.maxToolRounds ?? 20, data.timeoutMs ?? 300000,
          data.role ?? 'executor', data.isTemplate ? 1 : 0,
          data.isActive === false ? 0 : 1,
          data.createdBy ?? null, data.workspaceId ?? null)
      return db.prepare('SELECT * FROM agents WHERE id = ?').get(id) as AgentRow
    },

    getById(id: string): AgentRow | undefined {
      return db.prepare('SELECT * FROM agents WHERE id = ?').get(id) as AgentRow | undefined
    },

    listAll(workspaceId?: string): AgentRow[] {
      if (workspaceId) {
        return db.prepare('SELECT * FROM agents WHERE workspace_id = ? ORDER BY name').all(workspaceId) as AgentRow[]
      }
      return db.prepare('SELECT * FROM agents ORDER BY name').all() as AgentRow[]
    },

    listActive(workspaceId?: string): AgentRow[] {
      if (workspaceId) {
        return db.prepare('SELECT * FROM agents WHERE is_active = 1 AND (workspace_id = ? OR workspace_id IS NULL) ORDER BY name')
          .all(workspaceId) as AgentRow[]
      }
      return db.prepare('SELECT * FROM agents WHERE is_active = 1 ORDER BY name').all() as AgentRow[]
    },

    update(id: string, data: Partial<{
      displayName: string; avatar: string; description: string; systemPrompt: string
      llmProvider: string; llmModel: string; llmBaseUrl: string
      allowedTools: string[]; execution: string
      maxToolRounds: number; timeoutMs: number; role: string
      isActive: boolean; isTemplate: boolean
    }>): void {
      const sets: string[] = ['updated_at = unixepoch()']
      const values: unknown[] = []
      if (data.displayName !== undefined) { sets.push('display_name = ?'); values.push(data.displayName) }
      if (data.avatar !== undefined) { sets.push('avatar = ?'); values.push(data.avatar) }
      if (data.description !== undefined) { sets.push('description = ?'); values.push(data.description) }
      if (data.systemPrompt !== undefined) { sets.push('system_prompt = ?'); values.push(data.systemPrompt) }
      if (data.llmProvider !== undefined) { sets.push('llm_provider = ?'); values.push(data.llmProvider) }
      if (data.llmModel !== undefined) { sets.push('llm_model = ?'); values.push(data.llmModel) }
      if (data.llmBaseUrl !== undefined) { sets.push('llm_base_url = ?'); values.push(data.llmBaseUrl) }
      if (data.allowedTools !== undefined) { sets.push('allowed_tools = ?'); values.push(JSON.stringify(data.allowedTools)) }
      if (data.execution !== undefined) { sets.push('execution = ?'); values.push(data.execution) }
      if (data.maxToolRounds !== undefined) { sets.push('max_tool_rounds = ?'); values.push(data.maxToolRounds) }
      if (data.timeoutMs !== undefined) { sets.push('timeout_ms = ?'); values.push(data.timeoutMs) }
      if (data.role !== undefined) { sets.push('role = ?'); values.push(data.role) }
      if (data.isActive !== undefined) { sets.push('is_active = ?'); values.push(data.isActive ? 1 : 0) }
      if (data.isTemplate !== undefined) { sets.push('is_template = ?'); values.push(data.isTemplate ? 1 : 0) }
      values.push(id)
      db.prepare(`UPDATE agents SET ${sets.join(', ')} WHERE id = ?`).run(...values)
    },

    deleteById(id: string): void {
      db.prepare('DELETE FROM agents WHERE id = ?').run(id)
    },
  }
}
```

- [ ] **Step 4: 运行测试确认通过**

Run: `npx vitest run tests/unit/agent/agentRepo.test.ts`

- [ ] **Step 5: Commit**

```bash
git add src/main/database/repositories/agentRepo.ts tests/unit/agent/agentRepo.test.ts
git commit -m "feat(agent): add agentRepo with CRUD and workspace filtering"
```

---

### Task 3: AgentSkill 绑定仓储

**Files:**
- Create: `src/main/database/repositories/agentSkillRepo.ts`
- Create: `tests/unit/agent/agentSkillRepo.test.ts`

- [ ] **Step 1: 写失败测试**

```typescript
// tests/unit/agent/agentSkillRepo.test.ts
import { describe, it, expect, beforeEach } from 'vitest'
import Database from 'better-sqlite3'
import { createAgentSkillRepo } from '@main/database/repositories/agentSkillRepo'
import { randomUUID } from 'crypto'

function createTestDb(): Database.Database {
  const db = new Database(':memory:')
  db.exec(`CREATE TABLE agents (id TEXT PRIMARY KEY, name TEXT, display_name TEXT, system_prompt TEXT, allowed_tools TEXT DEFAULT '[]', execution TEXT DEFAULT 'main', max_tool_rounds INTEGER DEFAULT 20, timeout_ms INTEGER DEFAULT 300000, role TEXT DEFAULT 'executor', is_template INTEGER DEFAULT 0, is_active INTEGER DEFAULT 1, created_by TEXT, workspace_id TEXT, created_at INTEGER DEFAULT (unixepoch()), updated_at INTEGER DEFAULT (unixepoch()))`)
  db.exec(`CREATE TABLE skills (id TEXT PRIMARY KEY, name TEXT, display_name TEXT, description TEXT, content TEXT, version INTEGER DEFAULT 1, tags TEXT DEFAULT '[]', source TEXT DEFAULT 'user', file_path TEXT, allowed_tools TEXT DEFAULT '[]', allowed_agents TEXT DEFAULT '[]', auto_approve INTEGER DEFAULT 0, is_active INTEGER DEFAULT 1, created_by TEXT, workspace_id TEXT, created_at INTEGER DEFAULT (unixepoch()), updated_at INTEGER DEFAULT (unixepoch()), UNIQUE(name, workspace_id))`)
  db.exec(`CREATE TABLE agent_skills (agent_id TEXT NOT NULL, skill_id TEXT NOT NULL, priority INTEGER DEFAULT 0, PRIMARY KEY (agent_id, skill_id))`)
  return db
}

describe('agentSkillRepo', () => {
  let db: Database.Database
  let repo: ReturnType<typeof createAgentSkillRepo>
  let agentId: string, skillId1: string, skillId2: string

  beforeEach(() => {
    db = createTestDb(); repo = createAgentSkillRepo(db)
    agentId = randomUUID(); skillId1 = randomUUID(); skillId2 = randomUUID()
    db.prepare('INSERT INTO agents (id, name, display_name, system_prompt) VALUES (?, ?, ?, ?)').run(agentId, 'a', 'A', 'p')
    db.prepare('INSERT INTO skills (id, name, display_name, description, content) VALUES (?, ?, ?, ?, ?)').run(skillId1, 's1', 'S1', 'd', 'c')
    db.prepare('INSERT INTO skills (id, name, display_name, description, content) VALUES (?, ?, ?, ?, ?)').run(skillId2, 's2', 'S2', 'd', 'c')
  })

  it('should bind and list skills for agent', () => {
    repo.bind(agentId, skillId1, 0)
    repo.bind(agentId, skillId2, 1)
    const skills = repo.listByAgent(agentId)
    expect(skills).toHaveLength(2)
  })

  it('should unbind a skill', () => {
    repo.bind(agentId, skillId1)
    repo.unbind(agentId, skillId1)
    expect(repo.listByAgent(agentId)).toHaveLength(0)
  })
})
```

- [ ] **Step 2: 运行确认失败**

- [ ] **Step 3: 实现 agentSkillRepo.ts**

```typescript
// src/main/database/repositories/agentSkillRepo.ts
import type Database from 'better-sqlite3'

export interface AgentSkillRow {
  agent_id: string; skill_id: string; priority: number
}

export function createAgentSkillRepo(db: Database.Database) {
  return {
    bind(agentId: string, skillId: string, priority = 0): void {
      db.prepare('INSERT OR REPLACE INTO agent_skills (agent_id, skill_id, priority) VALUES (?, ?, ?)')
        .run(agentId, skillId, priority)
    },

    unbind(agentId: string, skillId: string): void {
      db.prepare('DELETE FROM agent_skills WHERE agent_id = ? AND skill_id = ?').run(agentId, skillId)
    },

    listByAgent(agentId: string): AgentSkillRow[] {
      return db.prepare('SELECT * FROM agent_skills WHERE agent_id = ? ORDER BY priority')
        .all(agentId) as AgentSkillRow[]
    },

    listBySkill(skillId: string): AgentSkillRow[] {
      return db.prepare('SELECT * FROM agent_skills WHERE skill_id = ?').all(skillId) as AgentSkillRow[]
    },
  }
}
```

- [ ] **Step 4: 运行测试确认通过**

Run: `npx vitest run tests/unit/agent/agentSkillRepo.test.ts`

- [ ] **Step 5: Commit**

```bash
git add src/main/database/repositories/agentSkillRepo.ts tests/unit/agent/agentSkillRepo.test.ts
git commit -m "feat(agent): add agentSkillRepo for skill binding"
```

---

## Chunk 2: 后端服务（IPC、ChatService 路由、类型更新）

### Task 4: IPC 通道 + 类型更新

**Files:**
- Modify: `src/shared/ipcChannels.ts`

- [ ] **Step 1: 新增 Agent-Skill IPC 通道，更新 AgentActivityEvent 类型**

```typescript
  // Agent-Skill 绑定
  AGENT_SKILLS_BIND: 'agent:skills:bind',
  AGENT_SKILLS_UNBIND: 'agent:skills:unbind',
  AGENT_SKILLS_LIST: 'agent:skills:list',
```

更新 `AgentActivityEvent` 接口中 `agentLayer` 为 `role`:
```typescript
export interface AgentActivityEvent {
  agentName: string
  role: 'router' | 'executor'  // 替换 agentLayer
  status: 'idle' | 'working' | 'waiting' | 'collaborating' | 'error' | 'completed'
  eventType: string
  taskId: string
  roomId?: string
  description?: string
  timestamp: number
}
```

- [ ] **Step 2: Commit**

```bash
git add src/shared/ipcChannels.ts
git commit -m "feat(agent): add agent-skill IPC channels, update AgentActivityEvent type"
```

---

### Task 5: Agent IPC Bridge 更新

**Files:**
- Modify: `src/main/bridge/agentBridge.ts` (或在 registerAllBridges 中添加)

- [ ] **Step 1: 新增 agent-skill 绑定接口**

在 agent bridge 注册函数中追加：
```typescript
ipcMain.handle(IPC.AGENT_SKILLS_BIND, async (_e, agentId: string, skillId: string, priority?: number) => {
  agentSkillRepo.bind(agentId, skillId, priority ?? 0)
})

ipcMain.handle(IPC.AGENT_SKILLS_UNBIND, async (_e, agentId: string, skillId: string) => {
  agentSkillRepo.unbind(agentId, skillId)
})

ipcMain.handle(IPC.AGENT_SKILLS_LIST, async (_e, agentId: string) => {
  return agentSkillRepo.listByAgent(agentId)
})
```

同时更新现有的 AGENT_LIST/GET/CREATE/UPDATE/DELETE 处理器，从 agentConfigRepo 改为 agentRepo。

- [ ] **Step 2: Commit**

```bash
git add src/main/bridge/agentBridge.ts
git commit -m "feat(agent): update agent bridge for new agents table and skill binding"
```

---

### Task 6: ChatService 路由改造

**Files:**
- Modify: `src/main/chat/ChatService.ts`

- [ ] **Step 1: 修改 sendMessage 添加 agent_id 路由逻辑**

在 `ChatService` 构造函数中注入 `agentRepo`（或在 bootstrap 中注入）。

在 `sendMessage()` 方法中，查询 `chat_rooms.agent_id`：
```typescript
// 在 sendMessage 开头：
const room = this.chatRepo.getRoomById(roomId)
if (room?.agent_id) {
  // Agent 专属聊天室：直接调用对应 Agent，跳过 Director
  const agent = this.agentRepo.getById(room.agent_id)
  if (agent) {
    return this.executeDirectAgent(agent, text, userId, workspaceId, roomId)
  }
}
// 否则走原有 Director 路由逻辑
```

新增 `executeDirectAgent` 私有方法：
```typescript
private async executeDirectAgent(
  agentRow: AgentRow, text: string, userId: string,
  workspaceId: string, roomId: string
): Promise<void> {
  // 1. 构建 AgentConfig from AgentRow
  // 2. 实例化 BaseAgent
  // 3. 加载该 agent 绑定的 skills
  // 4. 执行任务并流式返回结果
}
```

- [ ] **Step 2: typecheck**

- [ ] **Step 3: Commit**

```bash
git add src/main/chat/ChatService.ts
git commit -m "feat(agent): add agent_id routing in ChatService.sendMessage"
```

---

### Task 7: Bootstrap 集成

**Files:**
- Modify: `src/main/bootstrap.ts`

- [ ] **Step 1: 注册新仓储，注入到 bridge 和 ChatService**

```typescript
// 新增 import
import { createAgentRepo } from './database/repositories/agentRepo'
import { createAgentSkillRepo } from './database/repositories/agentSkillRepo'

// 在 repos 创建后：
const agentRepo = createAgentRepo(db)
const agentSkillRepo = createAgentSkillRepo(db)

// 注入到 bridges 和 ChatService
```

- [ ] **Step 2: typecheck**

- [ ] **Step 3: Commit**

```bash
git add src/main/bootstrap.ts
git commit -m "feat(agent): integrate agentRepo and agentSkillRepo into bootstrap"
```

---

## Chunk 3: 前端 UI

### Task 8: 重构 AgentConfigPage

**Files:**
- Modify: `src/renderer/pages/agents/AgentConfigPage.tsx`

- [ ] **Step 1: 扩展表单字段**

在现有表单基础上增加：
- LLM 配置区（Provider、Model、Base URL — 留空使用全局）
- Skill 绑定（多选列表，从 `SKILL_LIST` 获取可用 Skill）
- Tool 权限（勾选框，从 3 个内置 Tool 中选择）
- Role 选择（router / executor）
- 执行模式（main / worker）
- 高级设置折叠面板（超时、最大工具轮数）

- [ ] **Step 2: Commit**

```bash
git add src/renderer/pages/agents/AgentConfigPage.tsx
git commit -m "feat(agent): extend AgentConfigPage with LLM/Skill/Tool config"
```

---

### Task 9: 侧边栏 Agent 聊天入口

**Files:**
- Modify: `src/renderer/layout.tsx`

- [ ] **Step 1: 在侧边栏聊天室列表中展示 Agent 独立聊天室**

从 `useChatRooms` 获取房间列表，对 `agent_id` 非空的房间显示 Agent 头像和名称。

新增"创建 Agent 聊天室"按钮：调用 `CHAT_ROOM_CREATE` 时传入 `agent_id` 参数。

- [ ] **Step 2: Commit**

```bash
git add src/renderer/layout.tsx
git commit -m "feat(agent): add agent chat room entries in sidebar"
```

---

### Task 10: 最终集成

- [ ] **Step 1: 运行全部 agent 测试**

Run: `npx vitest run tests/unit/agent/agentRepo.test.ts tests/unit/agent/agentSkillRepo.test.ts`

- [ ] **Step 2: 全量 typecheck**

Run: `npm run typecheck`

- [ ] **Step 3: Commit**

```bash
git add -A
git commit -m "feat(agent): complete agent system flattening with UI"
```
