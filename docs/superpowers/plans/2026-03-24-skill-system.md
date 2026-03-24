# Skill 系统实施计划

> **For agentic workers:** REQUIRED: Use superpowers:subagent-driven-development (if subagents available) or superpowers:executing-plans to implement this plan. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 在现有 Skill 框架上扩展：新建 `skills` 表（取代 `skill_configs`）、版本管理、Agent 自我进化 + 审核机制、前端 Skill 管理 UI。

**Architecture:** 扩展现有 `SkillRepository` 和 `SkillLoader`，新增 `skills`/`skill_versions`/`skill_update_proposals`/`agent_skills` 数据表，重构 IPC bridge 支持 CRUD + 版本管理 + 审核，前端新增 Skill 列表/编辑/版本历史/审核页面。

**Tech Stack:** TypeScript, better-sqlite3, Electron IPC, React 19, Arco Design, SWR

**Spec:** `docs/superpowers/specs/2026-03-24-agent-skill-log-redesign.md` Section 2

---

## File Structure

### 新建文件
- `src/main/database/repositories/skillRepo.ts` — 新的 Skill 仓储（取代旧 SkillRepository）
- `src/main/database/repositories/skillVersionRepo.ts` — Skill 版本仓储
- `src/main/database/repositories/skillProposalRepo.ts` — Skill 更新提案仓储
- `src/main/database/repositories/agentSkillRepo.ts` — Agent-Skill 绑定仓储（在 Agent 系统计划中实现）
- `src/main/tool/builtin/ProposeSkillUpdateTool.ts` — 新内置工具
- `src/renderer/pages/skills/SkillListPage.tsx` — Skill 列表页
- `src/renderer/pages/skills/SkillEditPage.tsx` — Skill 编辑页
- `src/renderer/pages/skills/SkillVersionsPage.tsx` — 版本历史页
- `src/renderer/pages/skills/SkillProposalsPage.tsx` — 审核队列页
- `src/renderer/hooks/useSkills.ts` — Skill 相关 hooks
- `tests/unit/skill/skillRepo.test.ts` — Skill 仓储测试
- `tests/unit/skill/skillVersionRepo.test.ts` — 版本仓储测试
- `tests/unit/skill/skillProposalRepo.test.ts` — 提案仓储测试
- `tests/unit/skill/ProposeSkillUpdateTool.test.ts` — 工具测试

### 修改文件
- `src/main/database/schema.ts` — 新增 4 张表的 DDL，SCHEMA_VERSION 升级
- `src/main/database/migrations.ts` — 新增 v4→v5 迁移（含数据迁移逻辑）
- `src/shared/ipcChannels.ts` — 新增 Skill IPC 通道常量
- `src/main/bridge/skillBridge.ts` — 重写，使用新仓储，新增 CRUD/版本/审核接口
- `src/main/skill/SkillLoader.ts` — 重构，同步文件 Skill 到数据库
- `src/main/skill/SkillTypes.ts` — 扩展接口字段
- `src/main/tool/ToolRegistry.ts` — 无需改动（使用现有 register 方法）
- `src/main/bootstrap.ts` — 注册新仓储和新工具
- `src/preload.ts` — 新增 Skill 事件监听方法
- `src/renderer/router.tsx` — 新增 Skill 路由
- `src/renderer/layout.tsx` — 侧边栏新增 Skill 入口

---

## Chunk 1: 数据库层（表、迁移、仓储）

### Task 1: Schema 和迁移

**Files:**
- Modify: `src/main/database/schema.ts`
- Modify: `src/main/database/migrations.ts`

- [ ] **Step 1: 更新 schema.ts，新增 4 张表到 CREATE_TABLES**

在 `CREATE_TABLES` 字符串中追加 skills、skill_versions、skill_update_proposals、agent_skills 的 DDL。将 `SCHEMA_VERSION` 从 4 改为 5。

```typescript
// schema.ts 中 SCHEMA_VERSION 改为 5
export const SCHEMA_VERSION = 5

// 在 CREATE_TABLES 末尾追加：
CREATE TABLE IF NOT EXISTS skills (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  display_name TEXT NOT NULL,
  description TEXT NOT NULL,
  content TEXT NOT NULL,
  version INTEGER DEFAULT 1,
  tags TEXT DEFAULT '[]',
  source TEXT DEFAULT 'user',
  file_path TEXT,
  allowed_tools TEXT DEFAULT '[]',
  allowed_agents TEXT DEFAULT '[]',
  auto_approve INTEGER DEFAULT 0,
  is_active INTEGER DEFAULT 1,
  created_by TEXT,
  workspace_id TEXT,
  created_at INTEGER DEFAULT (unixepoch()),
  updated_at INTEGER DEFAULT (unixepoch()),
  UNIQUE(name, workspace_id)
);

CREATE TABLE IF NOT EXISTS skill_versions (
  id TEXT PRIMARY KEY,
  skill_id TEXT NOT NULL,
  version INTEGER NOT NULL,
  content TEXT NOT NULL,
  change_note TEXT,
  created_by TEXT,
  created_at INTEGER DEFAULT (unixepoch()),
  FOREIGN KEY (skill_id) REFERENCES skills(id) ON DELETE CASCADE,
  UNIQUE(skill_id, version)
);

CREATE TABLE IF NOT EXISTS skill_update_proposals (
  id TEXT PRIMARY KEY,
  skill_id TEXT NOT NULL,
  proposed_by TEXT NOT NULL,
  current_content TEXT NOT NULL,
  proposed_content TEXT NOT NULL,
  change_summary TEXT,
  status TEXT DEFAULT 'pending',
  reviewed_by TEXT,
  reviewed_at INTEGER,
  created_at INTEGER DEFAULT (unixepoch()),
  FOREIGN KEY (skill_id) REFERENCES skills(id) ON DELETE CASCADE
);

-- 注意：agent_id 暂时引用 agent_configs(id)，待 Agent 系统重构计划落地后改为 agents(id)
CREATE TABLE IF NOT EXISTS agent_skills (
  agent_id TEXT NOT NULL,
  skill_id TEXT NOT NULL,
  priority INTEGER DEFAULT 0,
  PRIMARY KEY (agent_id, skill_id),
  FOREIGN KEY (agent_id) REFERENCES agent_configs(id) ON DELETE CASCADE,
  FOREIGN KEY (skill_id) REFERENCES skills(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_skill_ws ON skills(workspace_id);
CREATE INDEX IF NOT EXISTS idx_skill_source ON skills(source);
CREATE INDEX IF NOT EXISTS idx_sv_skill ON skill_versions(skill_id, version);
CREATE INDEX IF NOT EXISTS idx_sup_skill ON skill_update_proposals(skill_id, status);
```

- [ ] **Step 2: 新增 migrateV4ToV5 函数到 migrations.ts**

```typescript
function migrateV4ToV5(db: Database.Database): void {
  const log = createChildLogger('migrations')
  log.info('Running migration v4 → v5: Skill system upgrade')

  const migrate = db.transaction(() => {
    // 1. 创建新表
    db.exec(`CREATE TABLE IF NOT EXISTS skills (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      display_name TEXT NOT NULL,
      description TEXT NOT NULL,
      content TEXT NOT NULL,
      version INTEGER DEFAULT 1,
      tags TEXT DEFAULT '[]',
      source TEXT DEFAULT 'user',
      file_path TEXT,
      allowed_tools TEXT DEFAULT '[]',
      allowed_agents TEXT DEFAULT '[]',
      auto_approve INTEGER DEFAULT 0,
      is_active INTEGER DEFAULT 1,
      created_by TEXT,
      workspace_id TEXT,
      created_at INTEGER DEFAULT (unixepoch()),
      updated_at INTEGER DEFAULT (unixepoch()),
      UNIQUE(name, workspace_id)
    )`)

    db.exec(`CREATE TABLE IF NOT EXISTS skill_versions (
      id TEXT PRIMARY KEY,
      skill_id TEXT NOT NULL,
      version INTEGER NOT NULL,
      content TEXT NOT NULL,
      change_note TEXT,
      created_by TEXT,
      created_at INTEGER DEFAULT (unixepoch()),
      FOREIGN KEY (skill_id) REFERENCES skills(id) ON DELETE CASCADE,
      UNIQUE(skill_id, version)
    )`)

    db.exec(`CREATE TABLE IF NOT EXISTS skill_update_proposals (
      id TEXT PRIMARY KEY,
      skill_id TEXT NOT NULL,
      proposed_by TEXT NOT NULL,
      current_content TEXT NOT NULL,
      proposed_content TEXT NOT NULL,
      change_summary TEXT,
      status TEXT DEFAULT 'pending',
      reviewed_by TEXT,
      reviewed_at INTEGER,
      created_at INTEGER DEFAULT (unixepoch()),
      FOREIGN KEY (skill_id) REFERENCES skills(id) ON DELETE CASCADE
    )`)

    db.exec(`CREATE TABLE IF NOT EXISTS agent_skills (
      agent_id TEXT NOT NULL,
      skill_id TEXT NOT NULL,
      priority INTEGER DEFAULT 0,
      PRIMARY KEY (agent_id, skill_id),
      FOREIGN KEY (agent_id) REFERENCES agents(id) ON DELETE CASCADE,
      FOREIGN KEY (skill_id) REFERENCES skills(id) ON DELETE CASCADE
    )`)

    // 2. 索引
    db.exec(`CREATE INDEX IF NOT EXISTS idx_skill_ws ON skills(workspace_id)`)
    db.exec(`CREATE INDEX IF NOT EXISTS idx_skill_source ON skills(source)`)
    db.exec(`CREATE INDEX IF NOT EXISTS idx_sv_skill ON skill_versions(skill_id, version)`)
    db.exec(`CREATE INDEX IF NOT EXISTS idx_sup_skill ON skill_update_proposals(skill_id, status)`)

    // 3. 从 skill_configs 迁移数据（仅迁移启用状态，内容后续由 SkillLoader 同步）
    const oldConfigs = db.prepare('SELECT name, enabled, workspace_id FROM skill_configs').all() as Array<{
      name: string; enabled: number; workspace_id: string | null
    }>

    const insertSkill = db.prepare(`INSERT OR IGNORE INTO skills
      (id, name, display_name, description, content, source, is_active, workspace_id)
      VALUES (?, ?, ?, ?, ?, 'builtin', ?, ?)`)

    for (const cfg of oldConfigs) {
      const id = randomUUID()
      insertSkill.run(id, cfg.name, cfg.name, cfg.name, '', cfg.enabled, cfg.workspace_id)
    }

    // 4. 重命名旧表
    db.exec(`ALTER TABLE skill_configs RENAME TO _legacy_skill_configs`)

    // 5. 更新版本
    db.prepare('UPDATE schema_version SET version = 5').run()
  })

  migrate()
  log.info('Migration v4 → v5 completed')
}
```

在 `runMigrations` 中添加：`if (currentVersion < 5) migrateV4ToV5(db)`

- [ ] **Step 3: 运行 typecheck 确认编译通过**

Run: `npx tsc --noEmit -p tsconfig.node.json`
Expected: 无错误

- [ ] **Step 4: Commit**

```bash
git add src/main/database/schema.ts src/main/database/migrations.ts
git commit -m "feat(skill): add skills tables and v4→v5 migration"
```

---

### Task 2: Skill 仓储

**Files:**
- Create: `src/main/database/repositories/skillRepo.ts`
- Create: `tests/skill/skillRepo.test.ts`

- [ ] **Step 1: 写失败测试**

```typescript
// tests/unit/skill/skillRepo.test.ts
import { describe, it, expect, beforeEach } from 'vitest'
import Database from 'better-sqlite3'
import { createSkillRepo, type SkillRow } from '@main/database/repositories/skillRepo'

function createTestDb(): Database.Database {
  const db = new Database(':memory:')
  db.exec(`CREATE TABLE skills (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    display_name TEXT NOT NULL,
    description TEXT NOT NULL,
    content TEXT NOT NULL,
    version INTEGER DEFAULT 1,
    tags TEXT DEFAULT '[]',
    source TEXT DEFAULT 'user',
    file_path TEXT,
    allowed_tools TEXT DEFAULT '[]',
    allowed_agents TEXT DEFAULT '[]',
    auto_approve INTEGER DEFAULT 0,
    is_active INTEGER DEFAULT 1,
    created_by TEXT,
    workspace_id TEXT,
    created_at INTEGER DEFAULT (unixepoch()),
    updated_at INTEGER DEFAULT (unixepoch()),
    UNIQUE(name, workspace_id)
  )`)
  return db
}

describe('skillRepo', () => {
  let db: Database.Database
  let repo: ReturnType<typeof createSkillRepo>

  beforeEach(() => {
    db = createTestDb()
    repo = createSkillRepo(db)
  })

  it('should create and retrieve a skill', () => {
    const skill = repo.create({
      name: 'test-skill',
      displayName: '测试技能',
      description: '用于测试',
      content: '# Test\n\nHello',
      source: 'user',
    })
    expect(skill.name).toBe('test-skill')
    expect(skill.display_name).toBe('测试技能')
    expect(skill.content).toBe('# Test\n\nHello')
    expect(skill.version).toBe(1)
    expect(skill.is_active).toBe(1)

    const found = repo.getById(skill.id)
    expect(found).toBeDefined()
    expect(found!.name).toBe('test-skill')
  })

  it('should list skills by workspace', () => {
    repo.create({ name: 's1', displayName: 'S1', description: 'd', content: 'c', source: 'user', workspaceId: 'ws1' })
    repo.create({ name: 's2', displayName: 'S2', description: 'd', content: 'c', source: 'user', workspaceId: 'ws2' })

    const ws1Skills = repo.listByWorkspace('ws1')
    expect(ws1Skills).toHaveLength(1)
    expect(ws1Skills[0].name).toBe('s1')
  })

  it('should update skill content and bump version', () => {
    const skill = repo.create({ name: 'sk', displayName: 'SK', description: 'd', content: 'v1', source: 'user' })
    repo.updateContent(skill.id, '# Updated\n\nv2', 'test update')

    const updated = repo.getById(skill.id)!
    expect(updated.content).toBe('# Updated\n\nv2')
    expect(updated.version).toBe(2)
  })

  it('should find skill by name and workspace', () => {
    repo.create({ name: 'findme', displayName: 'FM', description: 'd', content: 'c', source: 'user', workspaceId: 'ws1' })
    const found = repo.getByNameAndWorkspace('findme', 'ws1')
    expect(found).toBeDefined()
    expect(found!.name).toBe('findme')

    const notFound = repo.getByNameAndWorkspace('findme', 'ws2')
    expect(notFound).toBeUndefined()
  })

  it('should delete a skill', () => {
    const skill = repo.create({ name: 'del', displayName: 'D', description: 'd', content: 'c', source: 'user' })
    repo.deleteById(skill.id)
    expect(repo.getById(skill.id)).toBeUndefined()
  })
})
```

- [ ] **Step 2: 运行测试确认失败**

Run: `npx vitest run tests/unit/skill/skillRepo.test.ts`
Expected: FAIL — module not found

- [ ] **Step 3: 实现 skillRepo.ts**

```typescript
// src/main/database/repositories/skillRepo.ts
import type Database from 'better-sqlite3'
import { randomUUID } from 'crypto'

export interface SkillRow {
  id: string
  name: string
  display_name: string
  description: string
  content: string
  version: number
  tags: string
  source: string
  file_path: string | null
  allowed_tools: string
  allowed_agents: string
  auto_approve: number
  is_active: number
  created_by: string | null
  workspace_id: string | null
  created_at: number
  updated_at: number
}

interface CreateSkillData {
  name: string
  displayName: string
  description: string
  content: string
  source: 'builtin' | 'user' | 'file'
  filePath?: string
  tags?: string[]
  allowedTools?: string[]
  allowedAgents?: string[]
  workspaceId?: string
  createdBy?: string
}

export function createSkillRepo(db: Database.Database) {
  return {
    create(data: CreateSkillData): SkillRow {
      const id = randomUUID()
      db.prepare(`INSERT INTO skills
        (id, name, display_name, description, content, source, file_path, tags, allowed_tools, allowed_agents, workspace_id, created_by)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
        .run(
          id, data.name, data.displayName, data.description, data.content, data.source,
          data.filePath ?? null,
          JSON.stringify(data.tags ?? []),
          JSON.stringify(data.allowedTools ?? []),
          JSON.stringify(data.allowedAgents ?? []),
          data.workspaceId ?? null,
          data.createdBy ?? null
        )
      const row = this.getById(id)
      if (!row) throw new Error(`Insert succeeded but skill ${id} not found`)
      return row
    },

    getById(id: string): SkillRow | undefined {
      return db.prepare('SELECT * FROM skills WHERE id = ?').get(id) as SkillRow | undefined
    },

    getByNameAndWorkspace(name: string, workspaceId?: string): SkillRow | undefined {
      if (workspaceId) {
        return db.prepare('SELECT * FROM skills WHERE name = ? AND workspace_id = ?')
          .get(name, workspaceId) as SkillRow | undefined
      }
      return db.prepare('SELECT * FROM skills WHERE name = ? AND workspace_id IS NULL')
        .get(name) as SkillRow | undefined
    },

    listByWorkspace(workspaceId: string): SkillRow[] {
      return db.prepare('SELECT * FROM skills WHERE workspace_id = ? ORDER BY name')
        .all(workspaceId) as SkillRow[]
    },

    listAll(): SkillRow[] {
      return db.prepare('SELECT * FROM skills ORDER BY name').all() as SkillRow[]
    },

    listActive(workspaceId?: string): SkillRow[] {
      if (workspaceId) {
        return db.prepare('SELECT * FROM skills WHERE is_active = 1 AND (workspace_id = ? OR workspace_id IS NULL) ORDER BY name')
          .all(workspaceId) as SkillRow[]
      }
      return db.prepare('SELECT * FROM skills WHERE is_active = 1 ORDER BY name').all() as SkillRow[]
    },

    updateContent(id: string, newContent: string, changeNote?: string): void {
      const current = this.getById(id)
      if (!current) throw new Error(`Skill ${id} not found`)

      const newVersion = current.version + 1
      db.transaction(() => {
        // 保存旧版本
        db.prepare(`INSERT INTO skill_versions (id, skill_id, version, content, change_note, created_by)
          VALUES (?, ?, ?, ?, ?, 'system')`)
          .run(randomUUID(), id, current.version, current.content, changeNote ?? null)

        // 更新当前内容
        db.prepare('UPDATE skills SET content = ?, version = ?, updated_at = unixepoch() WHERE id = ?')
          .run(newContent, newVersion, id)
      })()
    },

    update(id: string, data: Partial<{
      displayName: string; description: string; tags: string[];
      allowedTools: string[]; allowedAgents: string[];
      autoApprove: boolean; isActive: boolean
    }>): void {
      const sets: string[] = ['updated_at = unixepoch()']
      const values: unknown[] = []

      if (data.displayName !== undefined) { sets.push('display_name = ?'); values.push(data.displayName) }
      if (data.description !== undefined) { sets.push('description = ?'); values.push(data.description) }
      if (data.tags !== undefined) { sets.push('tags = ?'); values.push(JSON.stringify(data.tags)) }
      if (data.allowedTools !== undefined) { sets.push('allowed_tools = ?'); values.push(JSON.stringify(data.allowedTools)) }
      if (data.allowedAgents !== undefined) { sets.push('allowed_agents = ?'); values.push(JSON.stringify(data.allowedAgents)) }
      if (data.autoApprove !== undefined) { sets.push('auto_approve = ?'); values.push(data.autoApprove ? 1 : 0) }
      if (data.isActive !== undefined) { sets.push('is_active = ?'); values.push(data.isActive ? 1 : 0) }

      values.push(id)
      db.prepare(`UPDATE skills SET ${sets.join(', ')} WHERE id = ?`).run(...values)
    },

    deleteById(id: string): void {
      db.prepare('DELETE FROM skills WHERE id = ?').run(id)
    },

    toggleActive(id: string, isActive: boolean): void {
      db.prepare('UPDATE skills SET is_active = ?, updated_at = unixepoch() WHERE id = ?')
        .run(isActive ? 1 : 0, id)
    },
  }
}
```

- [ ] **Step 4: 运行测试确认通过**

Run: `npx vitest run tests/unit/skill/skillRepo.test.ts`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src/main/database/repositories/skillRepo.ts tests/skill/skillRepo.test.ts
git commit -m "feat(skill): add skillRepo with CRUD and version bumping"
```

---

### Task 3: Skill 版本仓储

**Files:**
- Create: `src/main/database/repositories/skillVersionRepo.ts`
- Create: `tests/skill/skillVersionRepo.test.ts`

- [ ] **Step 1: 写失败测试**

```typescript
// tests/unit/skill/skillVersionRepo.test.ts
import { describe, it, expect, beforeEach } from 'vitest'
import Database from 'better-sqlite3'
import { createSkillVersionRepo } from '@main/database/repositories/skillVersionRepo'
import { randomUUID } from 'crypto'

function createTestDb(): Database.Database {
  const db = new Database(':memory:')
  db.exec(`CREATE TABLE skills (
    id TEXT PRIMARY KEY, name TEXT, display_name TEXT, description TEXT, content TEXT,
    version INTEGER DEFAULT 1, tags TEXT DEFAULT '[]', source TEXT DEFAULT 'user',
    file_path TEXT, allowed_tools TEXT DEFAULT '[]', allowed_agents TEXT DEFAULT '[]',
    auto_approve INTEGER DEFAULT 0, is_active INTEGER DEFAULT 1, created_by TEXT,
    workspace_id TEXT, created_at INTEGER DEFAULT (unixepoch()), updated_at INTEGER DEFAULT (unixepoch()),
    UNIQUE(name, workspace_id)
  )`)
  db.exec(`CREATE TABLE skill_versions (
    id TEXT PRIMARY KEY, skill_id TEXT NOT NULL, version INTEGER NOT NULL,
    content TEXT NOT NULL, change_note TEXT, created_by TEXT,
    created_at INTEGER DEFAULT (unixepoch()),
    FOREIGN KEY (skill_id) REFERENCES skills(id) ON DELETE CASCADE,
    UNIQUE(skill_id, version)
  )`)
  return db
}

describe('skillVersionRepo', () => {
  let db: Database.Database
  let repo: ReturnType<typeof createSkillVersionRepo>
  let skillId: string

  beforeEach(() => {
    db = createTestDb()
    repo = createSkillVersionRepo(db)
    skillId = randomUUID()
    db.prepare('INSERT INTO skills (id, name, display_name, description, content) VALUES (?, ?, ?, ?, ?)')
      .run(skillId, 'test', 'Test', 'desc', 'v1 content')
  })

  it('should list versions for a skill', () => {
    repo.create(skillId, 1, 'v1 content', 'Initial version', 'system')
    repo.create(skillId, 2, 'v2 content', 'Updated', 'agent-x')

    const versions = repo.listBySkill(skillId)
    expect(versions).toHaveLength(2)
    expect(versions[0].version).toBe(2) // 降序
    expect(versions[1].version).toBe(1)
  })

  it('should get specific version content', () => {
    repo.create(skillId, 1, 'v1 content', 'Init', 'system')
    const v = repo.getVersion(skillId, 1)
    expect(v).toBeDefined()
    expect(v!.content).toBe('v1 content')
  })
})
```

- [ ] **Step 2: 运行测试确认失败**

Run: `npx vitest run tests/unit/skill/skillVersionRepo.test.ts`
Expected: FAIL

- [ ] **Step 3: 实现 skillVersionRepo.ts**

```typescript
// src/main/database/repositories/skillVersionRepo.ts
import type Database from 'better-sqlite3'
import { randomUUID } from 'crypto'

export interface SkillVersionRow {
  id: string
  skill_id: string
  version: number
  content: string
  change_note: string | null
  created_by: string | null
  created_at: number
}

export function createSkillVersionRepo(db: Database.Database) {
  return {
    create(skillId: string, version: number, content: string, changeNote?: string, createdBy?: string): SkillVersionRow {
      const id = randomUUID()
      db.prepare(`INSERT INTO skill_versions (id, skill_id, version, content, change_note, created_by) VALUES (?, ?, ?, ?, ?, ?)`)
        .run(id, skillId, version, content, changeNote ?? null, createdBy ?? null)
      return db.prepare('SELECT * FROM skill_versions WHERE id = ?').get(id) as SkillVersionRow
    },

    listBySkill(skillId: string): SkillVersionRow[] {
      return db.prepare('SELECT * FROM skill_versions WHERE skill_id = ? ORDER BY version DESC')
        .all(skillId) as SkillVersionRow[]
    },

    getVersion(skillId: string, version: number): SkillVersionRow | undefined {
      return db.prepare('SELECT * FROM skill_versions WHERE skill_id = ? AND version = ?')
        .get(skillId, version) as SkillVersionRow | undefined
    },
  }
}
```

- [ ] **Step 4: 运行测试确认通过**

Run: `npx vitest run tests/unit/skill/skillVersionRepo.test.ts`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src/main/database/repositories/skillVersionRepo.ts tests/skill/skillVersionRepo.test.ts
git commit -m "feat(skill): add skillVersionRepo for version history"
```

---

### Task 4: Skill 更新提案仓储

**Files:**
- Create: `src/main/database/repositories/skillProposalRepo.ts`
- Create: `tests/skill/skillProposalRepo.test.ts`

- [ ] **Step 1: 写失败测试**

```typescript
// tests/unit/skill/skillProposalRepo.test.ts
import { describe, it, expect, beforeEach } from 'vitest'
import Database from 'better-sqlite3'
import { createSkillProposalRepo } from '@main/database/repositories/skillProposalRepo'
import { randomUUID } from 'crypto'

function createTestDb(): Database.Database {
  const db = new Database(':memory:')
  db.exec(`CREATE TABLE skills (
    id TEXT PRIMARY KEY, name TEXT, display_name TEXT, description TEXT, content TEXT,
    version INTEGER DEFAULT 1, tags TEXT DEFAULT '[]', source TEXT DEFAULT 'user',
    file_path TEXT, allowed_tools TEXT DEFAULT '[]', allowed_agents TEXT DEFAULT '[]',
    auto_approve INTEGER DEFAULT 0, is_active INTEGER DEFAULT 1, created_by TEXT,
    workspace_id TEXT, created_at INTEGER DEFAULT (unixepoch()), updated_at INTEGER DEFAULT (unixepoch()),
    UNIQUE(name, workspace_id)
  )`)
  db.exec(`CREATE TABLE skill_update_proposals (
    id TEXT PRIMARY KEY, skill_id TEXT NOT NULL, proposed_by TEXT NOT NULL,
    current_content TEXT NOT NULL, proposed_content TEXT NOT NULL,
    change_summary TEXT, status TEXT DEFAULT 'pending',
    reviewed_by TEXT, reviewed_at INTEGER, created_at INTEGER DEFAULT (unixepoch()),
    FOREIGN KEY (skill_id) REFERENCES skills(id) ON DELETE CASCADE
  )`)
  return db
}

describe('skillProposalRepo', () => {
  let db: Database.Database
  let repo: ReturnType<typeof createSkillProposalRepo>
  let skillId: string

  beforeEach(() => {
    db = createTestDb()
    repo = createSkillProposalRepo(db)
    skillId = randomUUID()
    db.prepare('INSERT INTO skills (id, name, display_name, description, content) VALUES (?, ?, ?, ?, ?)')
      .run(skillId, 'test', 'Test', 'desc', 'original')
  })

  it('should create a proposal', () => {
    const p = repo.create({
      skillId,
      proposedBy: 'DataAgent',
      currentContent: 'original',
      proposedContent: 'improved',
      changeSummary: 'Added error handling section',
    })
    expect(p.status).toBe('pending')
    expect(p.proposed_by).toBe('DataAgent')
  })

  it('should list pending proposals', () => {
    repo.create({ skillId, proposedBy: 'A1', currentContent: 'c', proposedContent: 'p1', changeSummary: 's1' })
    repo.create({ skillId, proposedBy: 'A2', currentContent: 'c', proposedContent: 'p2', changeSummary: 's2' })

    const pending = repo.listPending()
    expect(pending).toHaveLength(2)
  })

  it('should approve a proposal', () => {
    const p = repo.create({ skillId, proposedBy: 'A1', currentContent: 'c', proposedContent: 'p1', changeSummary: 's' })
    repo.review(p.id, 'approved', 'user-1')

    const reviewed = repo.getById(p.id)!
    expect(reviewed.status).toBe('approved')
    expect(reviewed.reviewed_by).toBe('user-1')
  })

  it('should reject a proposal', () => {
    const p = repo.create({ skillId, proposedBy: 'A1', currentContent: 'c', proposedContent: 'p', changeSummary: 's' })
    repo.review(p.id, 'rejected', 'user-1')

    expect(repo.getById(p.id)!.status).toBe('rejected')
  })
})
```

- [ ] **Step 2: 运行测试确认失败**

Run: `npx vitest run tests/unit/skill/skillProposalRepo.test.ts`
Expected: FAIL

- [ ] **Step 3: 实现 skillProposalRepo.ts**

```typescript
// src/main/database/repositories/skillProposalRepo.ts
import type Database from 'better-sqlite3'
import { randomUUID } from 'crypto'

export interface SkillProposalRow {
  id: string
  skill_id: string
  proposed_by: string
  current_content: string
  proposed_content: string
  change_summary: string | null
  status: 'pending' | 'approved' | 'rejected'
  reviewed_by: string | null
  reviewed_at: number | null
  created_at: number
}

interface CreateProposalData {
  skillId: string
  proposedBy: string
  currentContent: string
  proposedContent: string
  changeSummary: string
}

export function createSkillProposalRepo(db: Database.Database) {
  return {
    create(data: CreateProposalData): SkillProposalRow {
      const id = randomUUID()
      db.prepare(`INSERT INTO skill_update_proposals
        (id, skill_id, proposed_by, current_content, proposed_content, change_summary)
        VALUES (?, ?, ?, ?, ?, ?)`)
        .run(id, data.skillId, data.proposedBy, data.currentContent, data.proposedContent, data.changeSummary)
      return this.getById(id)!
    },

    getById(id: string): SkillProposalRow | undefined {
      return db.prepare('SELECT * FROM skill_update_proposals WHERE id = ?').get(id) as SkillProposalRow | undefined
    },

    listPending(): SkillProposalRow[] {
      return db.prepare("SELECT * FROM skill_update_proposals WHERE status = 'pending' ORDER BY created_at DESC")
        .all() as SkillProposalRow[]
    },

    listBySkill(skillId: string): SkillProposalRow[] {
      return db.prepare('SELECT * FROM skill_update_proposals WHERE skill_id = ? ORDER BY created_at DESC')
        .all(skillId) as SkillProposalRow[]
    },

    review(id: string, status: 'approved' | 'rejected', reviewedBy: string): void {
      db.prepare('UPDATE skill_update_proposals SET status = ?, reviewed_by = ?, reviewed_at = unixepoch() WHERE id = ?')
        .run(status, reviewedBy, id)
    },

    countPending(): number {
      const row = db.prepare("SELECT COUNT(*) as count FROM skill_update_proposals WHERE status = 'pending'").get() as { count: number }
      return row.count
    },
  }
}
```

- [ ] **Step 4: 运行测试确认通过**

Run: `npx vitest run tests/unit/skill/skillProposalRepo.test.ts`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src/main/database/repositories/skillProposalRepo.ts tests/skill/skillProposalRepo.test.ts
git commit -m "feat(skill): add skillProposalRepo for update proposals"
```

---

## Chunk 2: 后端服务（IPC、SkillLoader 重构、ProposeSkillUpdateTool）

### Task 5: IPC 通道常量

**Files:**
- Modify: `src/shared/ipcChannels.ts`

- [ ] **Step 1: 新增 Skill IPC 通道常量**

在 `IPC` 对象中 SKILL_UNINSTALL 之后追加：

```typescript
  // Skill CRUD + 版本管理 + 审核
  SKILL_CREATE: 'skill:create',
  SKILL_UPDATE: 'skill:update',
  SKILL_DELETE: 'skill:delete',
  SKILL_VERSIONS: 'skill:versions',
  SKILL_ROLLBACK: 'skill:rollback',
  SKILL_PROPOSALS: 'skill:proposals',
  SKILL_PROPOSAL_REVIEW: 'skill:proposal:review',
  SKILL_RELOAD_FILES: 'skill:reload-files',

  // Skill 实时事件
  EVENT_SKILL_PROPOSAL: 'event:skill:proposal',
```

- [ ] **Step 2: 运行 typecheck**

Run: `npx tsc --noEmit -p tsconfig.node.json`
Expected: 无错误

- [ ] **Step 3: Commit**

```bash
git add src/shared/ipcChannels.ts
git commit -m "feat(skill): add new IPC channel constants"
```

---

### Task 6: 重写 Skill IPC Bridge

**Files:**
- Modify: `src/main/bridge/skillBridge.ts`

- [ ] **Step 1: 重写 skillBridge.ts**

```typescript
// src/main/bridge/skillBridge.ts
import { ipcMain, BrowserWindow } from 'electron'
import { IPC } from '../../shared/ipcChannels'
import type { SkillLoader } from '../skill/SkillLoader'
import type { createSkillRepo } from '../database/repositories/skillRepo'
import type { createSkillVersionRepo } from '../database/repositories/skillVersionRepo'
import type { createSkillProposalRepo } from '../database/repositories/skillProposalRepo'

interface SkillBridgeDeps {
  skillRepo: ReturnType<typeof createSkillRepo>
  skillVersionRepo: ReturnType<typeof createSkillVersionRepo>
  skillProposalRepo: ReturnType<typeof createSkillProposalRepo>
  skillLoader: SkillLoader
}

export function registerSkillBridge(deps: SkillBridgeDeps): void {
  const { skillRepo, skillVersionRepo, skillProposalRepo, skillLoader } = deps

  // --- 列表和获取（兼容旧通道） ---
  ipcMain.handle(IPC.SKILL_LIST, async () => {
    return skillRepo.listAll()
  })

  ipcMain.handle(IPC.SKILL_GET, async (_e, id: string) => {
    return skillRepo.getById(id) ?? null
  })

  ipcMain.handle(IPC.SKILL_TOGGLE, async (_e, id: string, isActive: boolean) => {
    skillRepo.toggleActive(id, isActive)
  })

  // --- CRUD ---
  ipcMain.handle(IPC.SKILL_CREATE, async (_e, data: {
    name: string; displayName: string; description: string; content: string;
    tags?: string[]; workspaceId?: string; createdBy?: string
  }) => {
    return skillRepo.create({ ...data, source: 'user' })
  })

  ipcMain.handle(IPC.SKILL_UPDATE, async (_e, id: string, data: {
    content?: string; displayName?: string; description?: string;
    tags?: string[]; changeNote?: string
  }) => {
    if (data.content !== undefined) {
      skillRepo.updateContent(id, data.content, data.changeNote)
    }
    const { content: _, changeNote: __, ...meta } = data
    if (Object.keys(meta).length > 0) {
      skillRepo.update(id, meta)
    }
    return skillRepo.getById(id)
  })

  ipcMain.handle(IPC.SKILL_DELETE, async (_e, id: string) => {
    skillRepo.deleteById(id)
  })

  // --- 版本管理 ---
  ipcMain.handle(IPC.SKILL_VERSIONS, async (_e, skillId: string) => {
    return skillVersionRepo.listBySkill(skillId)
  })

  ipcMain.handle(IPC.SKILL_ROLLBACK, async (_e, skillId: string, targetVersion: number) => {
    const versionRow = skillVersionRepo.getVersion(skillId, targetVersion)
    if (!versionRow) throw new Error(`Version ${targetVersion} not found`)
    skillRepo.updateContent(skillId, versionRow.content, `Rollback to v${targetVersion}`)
    return skillRepo.getById(skillId)
  })

  // --- 审核 ---
  ipcMain.handle(IPC.SKILL_PROPOSALS, async () => {
    return skillProposalRepo.listPending()
  })

  ipcMain.handle(IPC.SKILL_PROPOSAL_REVIEW, async (_e, proposalId: string, action: 'approved' | 'rejected', reviewedBy: string) => {
    skillProposalRepo.review(proposalId, action, reviewedBy)

    if (action === 'approved') {
      const proposal = skillProposalRepo.getById(proposalId)!
      skillRepo.updateContent(proposal.skill_id, proposal.proposed_content, proposal.change_summary ?? 'Agent proposal approved')
    }
  })

  // --- 文件重新加载 ---
  ipcMain.handle(IPC.SKILL_RELOAD_FILES, async () => {
    skillLoader.loadAll()
    const fileSkills = skillLoader.getAll()
    let synced = 0
    for (const skill of fileSkills) {
      const existing = skillRepo.getByNameAndWorkspace(skill.name)
      if (existing) {
        if (existing.content !== skill.content) {
          skillRepo.updateContent(existing.id, skill.content, 'File sync')
          synced++
        }
      } else {
        skillRepo.create({
          name: skill.name,
          displayName: skill.name,
          description: skill.description,
          content: skill.content,
          source: 'file',
          filePath: skill.skillFile,
          tags: skill.tags,
          allowedTools: skill.allowedTools,
          allowedAgents: skill.allowedAgents,
        })
        synced++
      }
    }
    return { total: fileSkills.length, synced }
  })
}
```

- [ ] **Step 2: 运行 typecheck**

Run: `npx tsc --noEmit -p tsconfig.node.json`
Expected: 无错误（可能有 import 路径需要调整）

- [ ] **Step 3: Commit**

```bash
git add src/main/bridge/skillBridge.ts
git commit -m "feat(skill): rewrite skillBridge with CRUD, versioning, and proposals"
```

---

### Task 7: ProposeSkillUpdateTool

**Files:**
- Create: `src/main/tool/builtin/ProposeSkillUpdateTool.ts`
- Create: `tests/skill/ProposeSkillUpdateTool.test.ts`

- [ ] **Step 1: 写失败测试**

```typescript
// tests/unit/skill/ProposeSkillUpdateTool.test.ts
import { describe, it, expect, beforeEach } from 'vitest'
import Database from 'better-sqlite3'
import { ProposeSkillUpdateTool } from '@main/tool/builtin/ProposeSkillUpdateTool'
import { createSkillRepo } from '@main/database/repositories/skillRepo'
import { createSkillProposalRepo } from '@main/database/repositories/skillProposalRepo'

function createTestDb(): Database.Database {
  const db = new Database(':memory:')
  // 创建必要的表（省略完整 DDL，复用之前测试的模式）
  db.exec(`CREATE TABLE skills (
    id TEXT PRIMARY KEY, name TEXT NOT NULL, display_name TEXT, description TEXT,
    content TEXT NOT NULL, version INTEGER DEFAULT 1, tags TEXT DEFAULT '[]',
    source TEXT DEFAULT 'user', file_path TEXT, allowed_tools TEXT DEFAULT '[]',
    allowed_agents TEXT DEFAULT '[]', auto_approve INTEGER DEFAULT 0,
    is_active INTEGER DEFAULT 1, created_by TEXT, workspace_id TEXT,
    created_at INTEGER DEFAULT (unixepoch()), updated_at INTEGER DEFAULT (unixepoch()),
    UNIQUE(name, workspace_id)
  )`)
  db.exec(`CREATE TABLE skill_update_proposals (
    id TEXT PRIMARY KEY, skill_id TEXT NOT NULL, proposed_by TEXT NOT NULL,
    current_content TEXT NOT NULL, proposed_content TEXT NOT NULL,
    change_summary TEXT, status TEXT DEFAULT 'pending',
    reviewed_by TEXT, reviewed_at INTEGER, created_at INTEGER DEFAULT (unixepoch()),
    FOREIGN KEY (skill_id) REFERENCES skills(id) ON DELETE CASCADE
  )`)
  db.exec(`CREATE TABLE skill_versions (
    id TEXT PRIMARY KEY, skill_id TEXT NOT NULL, version INTEGER NOT NULL,
    content TEXT NOT NULL, change_note TEXT, created_by TEXT,
    created_at INTEGER DEFAULT (unixepoch()),
    FOREIGN KEY (skill_id) REFERENCES skills(id) ON DELETE CASCADE,
    UNIQUE(skill_id, version)
  )`)
  return db
}

describe('ProposeSkillUpdateTool', () => {
  let tool: ProposeSkillUpdateTool
  let skillRepo: ReturnType<typeof createSkillRepo>
  let proposalRepo: ReturnType<typeof createSkillProposalRepo>

  beforeEach(() => {
    const db = createTestDb()
    skillRepo = createSkillRepo(db)
    proposalRepo = createSkillProposalRepo(db)
    tool = new ProposeSkillUpdateTool(skillRepo, proposalRepo)
  })

  it('should have correct tool definition', () => {
    expect(tool.definition.function.name).toBe('propose_skill_update')
  })

  it('should create a pending proposal when auto_approve is off', async () => {
    skillRepo.create({ name: 'my-skill', displayName: 'My', description: 'd', content: 'old content', source: 'user' })

    const result = await tool.execute({
      skill_name: 'my-skill',
      proposed_content: 'new content',
      change_summary: 'Improved error handling',
      agent_name: 'TestAgent',
    }, { workingDir: process.cwd() })

    expect(result.success).toBe(true)
    expect(result.output).toContain('待审核')

    const pending = proposalRepo.listPending()
    expect(pending).toHaveLength(1)
    expect(pending[0].proposed_content).toBe('new content')
  })

  it('should auto-apply when auto_approve is on', async () => {
    const skill = skillRepo.create({ name: 'auto-skill', displayName: 'A', description: 'd', content: 'old', source: 'user' })
    skillRepo.update(skill.id, { autoApprove: true })

    const result = await tool.execute({
      skill_name: 'auto-skill',
      proposed_content: 'auto updated',
      change_summary: 'Auto improvement',
      agent_name: 'TestAgent',
    }, { workingDir: process.cwd() })

    expect(result.success).toBe(true)
    expect(result.output).toContain('已自动')

    const updated = skillRepo.getByNameAndWorkspace('auto-skill')!
    expect(updated.content).toBe('auto updated')
    expect(updated.version).toBe(2)
  })

  it('should fail if skill not found', async () => {
    const result = await tool.execute({
      skill_name: 'nonexistent',
      proposed_content: 'x',
      change_summary: 'y',
      agent_name: 'TestAgent',
    }, { workingDir: process.cwd() })

    expect(result.success).toBe(false)
    expect(result.output).toContain('未找到')
  })
})
```

- [ ] **Step 2: 运行测试确认失败**

Run: `npx vitest run tests/unit/skill/ProposeSkillUpdateTool.test.ts`
Expected: FAIL

- [ ] **Step 3: 实现 ProposeSkillUpdateTool.ts**

```typescript
// src/main/tool/builtin/ProposeSkillUpdateTool.ts
import type { ToolExecutor, ToolDefinition, ToolContext, ToolResult } from '../types'
import type { createSkillRepo } from '../../database/repositories/skillRepo'
import type { createSkillProposalRepo } from '../../database/repositories/skillProposalRepo'

export class ProposeSkillUpdateTool implements ToolExecutor {
  readonly definition: ToolDefinition = {
    type: 'function',
    function: {
      name: 'propose_skill_update',
      description: '当你发现当前 Skill 的内容可以改进时，提交更新提案。只有在执行任务后反思发现 Skill 需要改进时才使用。',
      parameters: {
        type: 'object',
        properties: {
          skill_name: { type: 'string', description: '要更新的 Skill 名称' },
          proposed_content: { type: 'string', description: '改进后的完整 Markdown 内容' },
          change_summary: { type: 'string', description: '变更说明：改了什么、为什么改' },
        },
        required: ['skill_name', 'proposed_content', 'change_summary'],
      },
    },
  }

  constructor(
    private skillRepo: ReturnType<typeof createSkillRepo>,
    private proposalRepo: ReturnType<typeof createSkillProposalRepo>,
  ) {}

  async execute(args: Record<string, unknown>, _context: ToolContext): Promise<ToolResult> {
    const skillName = String(args.skill_name ?? '')
    const proposedContent = String(args.proposed_content ?? '')
    const changeSummary = String(args.change_summary ?? '')
    const agentName = String(args.agent_name ?? 'unknown')

    const skill = this.skillRepo.getByNameAndWorkspace(skillName)
    if (!skill) {
      return { success: false, output: `未找到名为 "${skillName}" 的 Skill` }
    }

    if (skill.auto_approve) {
      // 自动生效
      this.skillRepo.updateContent(skill.id, proposedContent, `[${agentName}] ${changeSummary}`)
      return { success: true, output: `Skill "${skillName}" 已自动更新至 v${skill.version + 1}。变更说明：${changeSummary}` }
    }

    // 提交待审核提案
    this.proposalRepo.create({
      skillId: skill.id,
      proposedBy: agentName,
      currentContent: skill.content,
      proposedContent,
      changeSummary,
    })

    return { success: true, output: `已提交 Skill "${skillName}" 的更新提案（待审核）。变更说明：${changeSummary}` }
  }
}
```

- [ ] **Step 4: 运行测试确认通过**

Run: `npx vitest run tests/unit/skill/ProposeSkillUpdateTool.test.ts`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src/main/tool/builtin/ProposeSkillUpdateTool.ts tests/skill/ProposeSkillUpdateTool.test.ts
git commit -m "feat(skill): add ProposeSkillUpdateTool for agent self-evolution"
```

---

### Task 8: Bootstrap 集成

**Files:**
- Modify: `src/main/bootstrap.ts`

- [ ] **Step 1: 在 bootstrap 中注册新仓储和工具**

**Import 变更**（在 bootstrap.ts 顶部）：
```typescript
// 移除旧 import:
// import { SkillRepository } from './skill/SkillRepository'

// 添加新 import:
import { createSkillRepo } from './database/repositories/skillRepo'
import { createSkillVersionRepo } from './database/repositories/skillVersionRepo'
import { createSkillProposalRepo } from './database/repositories/skillProposalRepo'
import { ProposeSkillUpdateTool } from './tool/builtin/ProposeSkillUpdateTool'
```

**移除旧代码**：
```typescript
// 删除: const skillRepo = new SkillRepository(db)
```

在 repos 对象附近追加：
```typescript
const skillRepo = createSkillRepo(db)
const skillVersionRepo = createSkillVersionRepo(db)
const skillProposalRepo = createSkillProposalRepo(db)
```

在 toolRegistry 注册后追加：
```typescript
toolRegistry.register(new ProposeSkillUpdateTool(skillRepo, skillProposalRepo))
```

替换旧的 `registerSkillBridge` 调用：
```typescript
registerSkillBridge({ skillRepo, skillVersionRepo, skillProposalRepo, skillLoader })
```

在启动后同步文件 Skill 到数据库：
```typescript
// 同步文件 Skill 到 DB
const fileSkills = skillLoader.getAll()
for (const skill of fileSkills) {
  const existing = skillRepo.getByNameAndWorkspace(skill.name)
  if (!existing) {
    skillRepo.create({
      name: skill.name, displayName: skill.name, description: skill.description,
      content: skill.content, source: skill.category === 'builtin' ? 'builtin' : 'file',
      filePath: skill.skillFile, tags: skill.tags,
      allowedTools: skill.allowedTools, allowedAgents: skill.allowedAgents,
    })
  } else if (existing.source === 'file' || existing.source === 'builtin') {
    if (existing.content !== skill.content) {
      skillRepo.updateContent(existing.id, skill.content, 'File sync on startup')
    }
  }
}
log.info({ count: fileSkills.length }, 'File skills synced to database')
```

- [ ] **Step 2: 运行 typecheck**

Run: `npx tsc --noEmit -p tsconfig.node.json`
Expected: 无错误

- [ ] **Step 3: Commit**

```bash
git add src/main/bootstrap.ts
git commit -m "feat(skill): integrate new skill repos and tool into bootstrap"
```

---

## Chunk 3: 前端 UI

### Task 9: Skill Hooks

**Files:**
- Create: `src/renderer/hooks/useSkills.ts`

- [ ] **Step 1: 创建 useSkills hook**

```typescript
// src/renderer/hooks/useSkills.ts
import { useCallback } from 'react'
import { useIpc } from './useIpc'
import { IPC } from '../../shared/ipcChannels'
import type { SkillRow } from '../../main/database/repositories/skillRepo'
import type { SkillVersionRow } from '../../main/database/repositories/skillVersionRepo'
import type { SkillProposalRow } from '../../main/database/repositories/skillProposalRepo'

export function useSkillList() {
  return useIpc<SkillRow[]>(IPC.SKILL_LIST)
}

export function useSkill(id: string | undefined) {
  return useIpc<SkillRow | null>(id ? IPC.SKILL_GET : (null as any), id)
}

export function useSkillVersions(skillId: string | undefined) {
  return useIpc<SkillVersionRow[]>(skillId ? IPC.SKILL_VERSIONS : (null as any), skillId)
}

export function useSkillProposals() {
  return useIpc<SkillProposalRow[]>(IPC.SKILL_PROPOSALS)
}

export function useSkillActions() {
  const createSkill = useCallback(async (data: {
    name: string; displayName: string; description: string; content: string;
    tags?: string[]; workspaceId?: string
  }) => {
    return window.electronAPI.invoke(IPC.SKILL_CREATE, data)
  }, [])

  const updateSkill = useCallback(async (id: string, data: {
    content?: string; displayName?: string; description?: string;
    tags?: string[]; changeNote?: string
  }) => {
    return window.electronAPI.invoke(IPC.SKILL_UPDATE, id, data)
  }, [])

  const deleteSkill = useCallback(async (id: string) => {
    return window.electronAPI.invoke(IPC.SKILL_DELETE, id)
  }, [])

  const toggleSkill = useCallback(async (id: string, isActive: boolean) => {
    return window.electronAPI.invoke(IPC.SKILL_TOGGLE, id, isActive)
  }, [])

  const rollbackSkill = useCallback(async (skillId: string, version: number) => {
    return window.electronAPI.invoke(IPC.SKILL_ROLLBACK, skillId, version)
  }, [])

  const reviewProposal = useCallback(async (proposalId: string, action: 'approved' | 'rejected', reviewedBy: string) => {
    return window.electronAPI.invoke(IPC.SKILL_PROPOSAL_REVIEW, proposalId, action, reviewedBy)
  }, [])

  const reloadFiles = useCallback(async () => {
    return window.electronAPI.invoke(IPC.SKILL_RELOAD_FILES)
  }, [])

  return { createSkill, updateSkill, deleteSkill, toggleSkill, rollbackSkill, reviewProposal, reloadFiles }
}
```

- [ ] **Step 2: 在 hooks/index.ts 中导出**

追加导出：
```typescript
export { useSkillList, useSkill, useSkillVersions, useSkillProposals, useSkillActions } from './useSkills'
```

- [ ] **Step 3: Commit**

```bash
git add src/renderer/hooks/useSkills.ts src/renderer/hooks/index.ts
git commit -m "feat(skill): add frontend skill hooks"
```

---

### Task 10: Skill 列表页

**Files:**
- Create: `src/renderer/pages/skills/SkillListPage.tsx`

- [ ] **Step 1: 创建 SkillListPage**

```typescript
// src/renderer/pages/skills/SkillListPage.tsx
import { Button, Card, Input, Space, Switch, Table, Tag, Modal } from '@arco-design/web-react'
import { IconPlus, IconRefresh, IconSearch } from '@arco-design/web-react/icon'
import { useState } from 'react'
import { useNavigate } from 'react-router'
import { useSkillList, useSkillActions } from '../../hooks'
import { LoadingState, ErrorState, EmptyState } from '../../components'

export default function SkillListPage() {
  const navigate = useNavigate()
  const { data: skills, loading, error, refresh } = useSkillList()
  const { toggleSkill, deleteSkill, reloadFiles } = useSkillActions()
  const [search, setSearch] = useState('')

  if (loading) return <LoadingState />
  if (error) return <ErrorState message={error.message} onRetry={refresh} />

  const filtered = (skills ?? []).filter(s =>
    !search || s.name.includes(search) || s.display_name.includes(search) || s.description.includes(search)
  )

  const sourceLabels: Record<string, string> = { builtin: '内置', user: '自定义', file: '文件' }
  const sourceColors: Record<string, string> = { builtin: 'blue', user: 'green', file: 'purple' }

  const columns = [
    {
      title: '名称',
      dataIndex: 'display_name',
      render: (name: string, row: any) => (
        <a onClick={() => navigate(`/skills/${row.id}`)} style={{ cursor: 'pointer', fontWeight: 500 }}>
          {name}
        </a>
      ),
    },
    { title: '描述', dataIndex: 'description', ellipsis: true },
    {
      title: '来源',
      dataIndex: 'source',
      width: 80,
      render: (s: string) => <Tag color={sourceColors[s] ?? 'gray'} size="small">{sourceLabels[s] ?? s}</Tag>,
    },
    {
      title: '版本',
      dataIndex: 'version',
      width: 60,
      render: (v: number) => `v${v}`,
    },
    {
      title: '启用',
      dataIndex: 'is_active',
      width: 60,
      render: (active: number, row: any) => (
        <Switch
          size="small"
          checked={active === 1}
          onChange={async (checked) => { await toggleSkill(row.id, checked); refresh() }}
        />
      ),
    },
    {
      title: '操作',
      width: 120,
      render: (_: any, row: any) => (
        <Space size="mini">
          <Button size="mini" type="text" onClick={() => navigate(`/skills/${row.id}`)}>编辑</Button>
          <Button size="mini" type="text" status="danger" onClick={() => {
            Modal.confirm({
              title: '删除 Skill',
              content: `确定删除 "${row.display_name}"？`,
              onOk: async () => { await deleteSkill(row.id); refresh() },
            })
          }}>删除</Button>
        </Space>
      ),
    },
  ]

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 16 }}>
        <Space>
          <Input
            prefix={<IconSearch />}
            placeholder="搜索 Skill..."
            value={search}
            onChange={setSearch}
            style={{ width: 240 }}
            allowClear
          />
        </Space>
        <Space>
          <Button icon={<IconRefresh />} onClick={async () => { await reloadFiles(); refresh() }}>
            重新加载文件
          </Button>
          <Button type="primary" icon={<IconPlus />} onClick={() => navigate('/skills/new')}>
            创建 Skill
          </Button>
        </Space>
      </div>

      {filtered.length === 0 ? (
        <EmptyState description="暂无 Skill" />
      ) : (
        <Card bodyStyle={{ padding: 0 }}>
          <Table columns={columns} data={filtered} rowKey="id" pagination={{ pageSize: 20 }} />
        </Card>
      )}
    </div>
  )
}
```

- [ ] **Step 2: 注册路由**

在 `src/renderer/router.tsx` 的 children 中追加：
```typescript
{ path: 'skills', Component: SkillListPage },
```

- [ ] **Step 3: 在侧边栏添加入口**

在 `src/renderer/layout.tsx` 的导航菜单中追加 Skill 入口。

- [ ] **Step 4: Commit**

```bash
git add src/renderer/pages/skills/SkillListPage.tsx src/renderer/router.tsx src/renderer/layout.tsx
git commit -m "feat(skill): add SkillListPage with CRUD UI"
```

---

### Task 11: Skill 编辑页

**Files:**
- Create: `src/renderer/pages/skills/SkillEditPage.tsx`

- [ ] **Step 1: 创建 SkillEditPage**

```typescript
// src/renderer/pages/skills/SkillEditPage.tsx
import { Button, Card, Form, Input, Select, Space, Switch } from '@arco-design/web-react'
import { IconHistory } from '@arco-design/web-react/icon'
import { useParams, useNavigate } from 'react-router'
import { useSkill, useSkillActions } from '../../hooks'
import { LoadingState, ErrorState } from '../../components'

export default function SkillEditPage() {
  const { id } = useParams<{ id: string }>()
  const navigate = useNavigate()
  const isNew = id === 'new'

  const { data: skill, loading, error, refresh } = useSkill(isNew ? undefined : id)
  const { createSkill, updateSkill } = useSkillActions()
  const [form] = Form.useForm()

  if (!isNew && loading) return <LoadingState />
  if (!isNew && error) return <ErrorState message={error.message} onRetry={refresh} />
  if (!isNew && !skill) return <ErrorState message="Skill 不存在" />

  const handleSave = async () => {
    try {
      const values = await form.validate()
      if (isNew) {
        const created = await createSkill({
          name: values.name,
          displayName: values.displayName,
          description: values.description,
          content: values.content,
          tags: values.tags ?? [],
        }) as any
        navigate(`/skills/${created.id}`, { replace: true })
      } else {
        await updateSkill(id!, {
          content: values.content,
          displayName: values.displayName,
          description: values.description,
          tags: values.tags,
          changeNote: values.changeNote,
        })
        refresh()
      }
    } catch { /* validation failed */ }
  }

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 16 }}>
        <h2 style={{ margin: 0 }}>{isNew ? '创建 Skill' : `编辑: ${skill?.display_name}`}</h2>
        <Space>
          {!isNew && (
            <Button icon={<IconHistory />} onClick={() => navigate(`/skills/${id}/versions`)}>
              版本历史
            </Button>
          )}
          <Button type="primary" onClick={handleSave}>保存</Button>
        </Space>
      </div>

      <Card>
        <Form
          form={form}
          layout="vertical"
          initialValues={isNew ? {} : {
            name: skill?.name,
            displayName: skill?.display_name,
            description: skill?.description,
            content: skill?.content,
            tags: JSON.parse(skill?.tags ?? '[]'),
            autoApprove: skill?.auto_approve === 1,
          }}
        >
          <Form.Item label="技能名称" field="name" rules={[{ required: true }]} disabled={!isNew}>
            <Input placeholder="如 data-analysis" />
          </Form.Item>

          <Form.Item label="显示名称" field="displayName" rules={[{ required: true }]}>
            <Input placeholder="如 数据分析流程" />
          </Form.Item>

          <Form.Item label="描述" field="description" rules={[{ required: true }]}>
            <Input placeholder="简短描述该 Skill 的功能" />
          </Form.Item>

          <Form.Item label="标签" field="tags">
            <Select mode="multiple" allowCreate placeholder="添加标签" />
          </Form.Item>

          <Form.Item label="Skill 内容 (Markdown)" field="content" rules={[{ required: true }]}>
            <Input.TextArea
              rows={20}
              style={{ fontFamily: "'Cascadia Code', 'Fira Code', monospace", fontSize: 13 }}
              placeholder="# 技能名称&#10;&#10;## 步骤&#10;1. ..."
            />
          </Form.Item>

          {!isNew && (
            <>
              <Form.Item label="变更说明" field="changeNote">
                <Input placeholder="本次修改的说明（可选）" />
              </Form.Item>
              <Form.Item label="允许 Agent 自动更新" field="autoApprove" triggerPropName="checked">
                <Switch />
              </Form.Item>
            </>
          )}
        </Form>
      </Card>
    </div>
  )
}
```

- [ ] **Step 2: 注册路由**

```typescript
{ path: 'skills/new', Component: SkillEditPage },
{ path: 'skills/:id', Component: SkillEditPage },
```

- [ ] **Step 3: Commit**

```bash
git add src/renderer/pages/skills/SkillEditPage.tsx src/renderer/router.tsx
git commit -m "feat(skill): add SkillEditPage with markdown editor"
```

---

### Task 12: Skill 版本历史页

**Files:**
- Create: `src/renderer/pages/skills/SkillVersionsPage.tsx`

- [ ] **Step 1: 创建 SkillVersionsPage**

```typescript
// src/renderer/pages/skills/SkillVersionsPage.tsx
import { Button, Card, Table, Tag, Modal } from '@arco-design/web-react'
import { useParams, useNavigate } from 'react-router'
import { useSkill, useSkillVersions, useSkillActions } from '../../hooks'
import { LoadingState, ErrorState, EmptyState } from '../../components'

export default function SkillVersionsPage() {
  const { id } = useParams<{ id: string }>()
  const navigate = useNavigate()
  const { data: skill } = useSkill(id)
  const { data: versions, loading, error, refresh } = useSkillVersions(id)
  const { rollbackSkill } = useSkillActions()

  if (loading) return <LoadingState />
  if (error) return <ErrorState message={error.message} onRetry={refresh} />

  const columns = [
    { title: '版本', dataIndex: 'version', width: 80, render: (v: number) => `v${v}` },
    { title: '变更说明', dataIndex: 'change_note', ellipsis: true, render: (n: string | null) => n ?? '-' },
    { title: '修改者', dataIndex: 'created_by', width: 120 },
    {
      title: '时间', dataIndex: 'created_at', width: 180,
      render: (ts: number) => new Date(ts * 1000).toLocaleString('zh-CN'),
    },
    {
      title: '操作', width: 100,
      render: (_: any, row: any) => {
        const isCurrent = row.version === skill?.version
        return isCurrent
          ? <Tag color="green" size="small">当前</Tag>
          : (
            <Button size="mini" type="text" onClick={() => {
              Modal.confirm({
                title: `回滚到 v${row.version}`,
                content: '当前内容将被该版本替换（同时创建新版本记录）。确定？',
                onOk: async () => { await rollbackSkill(id!, row.version); refresh(); navigate(`/skills/${id}`) },
              })
            }}>回滚</Button>
          )
      },
    },
  ]

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 16 }}>
        <h2 style={{ margin: 0 }}>{skill?.display_name} — 版本历史</h2>
        <Button onClick={() => navigate(`/skills/${id}`)}>返回编辑</Button>
      </div>

      {(versions ?? []).length === 0 ? (
        <EmptyState description="暂无版本记录" />
      ) : (
        <Card bodyStyle={{ padding: 0 }}>
          <Table
            columns={columns}
            data={versions ?? []}
            rowKey="id"
            pagination={false}
            expandedRowRender={(row: any) => (
              <pre style={{
                maxHeight: 300, overflow: 'auto', padding: 12, margin: 0,
                background: 'var(--color-fill-2)', borderRadius: 4, fontSize: 12,
                fontFamily: "'Cascadia Code', monospace", whiteSpace: 'pre-wrap',
              }}>
                {row.content}
              </pre>
            )}
          />
        </Card>
      )}
    </div>
  )
}
```

- [ ] **Step 2: 注册路由**

```typescript
{ path: 'skills/:id/versions', Component: SkillVersionsPage },
```

- [ ] **Step 3: Commit**

```bash
git add src/renderer/pages/skills/SkillVersionsPage.tsx src/renderer/router.tsx
git commit -m "feat(skill): add SkillVersionsPage with rollback"
```

---

### Task 13: Skill 审核队列页

**Files:**
- Create: `src/renderer/pages/skills/SkillProposalsPage.tsx`

- [ ] **Step 1: 创建 SkillProposalsPage**

```typescript
// src/renderer/pages/skills/SkillProposalsPage.tsx
import { Button, Card, Space, Table, Tag } from '@arco-design/web-react'
import { IconCheck, IconClose } from '@arco-design/web-react/icon'
import { useSkillProposals, useSkillActions } from '../../hooks'
import { LoadingState, ErrorState, EmptyState } from '../../components'

export default function SkillProposalsPage() {
  const { data: proposals, loading, error, refresh } = useSkillProposals()
  const { reviewProposal } = useSkillActions()

  if (loading) return <LoadingState />
  if (error) return <ErrorState message={error.message} onRetry={refresh} />

  const handleReview = async (id: string, action: 'approved' | 'rejected') => {
    await reviewProposal(id, action, 'current-user')
    refresh()
  }

  const columns = [
    { title: '提交者', dataIndex: 'proposed_by', width: 120 },
    { title: '变更说明', dataIndex: 'change_summary', ellipsis: true },
    {
      title: '状态', dataIndex: 'status', width: 80,
      render: (s: string) => {
        const colors: Record<string, string> = { pending: 'orange', approved: 'green', rejected: 'red' }
        const labels: Record<string, string> = { pending: '待审核', approved: '已批准', rejected: '已拒绝' }
        return <Tag color={colors[s]} size="small">{labels[s]}</Tag>
      },
    },
    {
      title: '时间', dataIndex: 'created_at', width: 160,
      render: (ts: number) => new Date(ts * 1000).toLocaleString('zh-CN'),
    },
    {
      title: '操作', width: 140,
      render: (_: any, row: any) => row.status === 'pending' ? (
        <Space size="mini">
          <Button size="mini" type="primary" icon={<IconCheck />} onClick={() => handleReview(row.id, 'approved')}>
            批准
          </Button>
          <Button size="mini" status="danger" icon={<IconClose />} onClick={() => handleReview(row.id, 'rejected')}>
            拒绝
          </Button>
        </Space>
      ) : null,
    },
  ]

  return (
    <div>
      <h2 style={{ marginBottom: 16 }}>Skill 更新审核</h2>

      {(proposals ?? []).length === 0 ? (
        <EmptyState description="暂无待审核的更新提案" />
      ) : (
        <Card bodyStyle={{ padding: 0 }}>
          <Table
            columns={columns}
            data={proposals ?? []}
            rowKey="id"
            pagination={false}
            expandedRowRender={(row: any) => (
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16, padding: 12 }}>
                <div>
                  <strong>当前内容：</strong>
                  <pre style={{
                    maxHeight: 300, overflow: 'auto', padding: 8, margin: '8px 0 0',
                    background: 'var(--color-fill-2)', borderRadius: 4, fontSize: 12,
                    fontFamily: "'Cascadia Code', monospace", whiteSpace: 'pre-wrap',
                  }}>
                    {row.current_content}
                  </pre>
                </div>
                <div>
                  <strong>提议内容：</strong>
                  <pre style={{
                    maxHeight: 300, overflow: 'auto', padding: 8, margin: '8px 0 0',
                    background: 'var(--color-fill-2)', borderRadius: 4, fontSize: 12,
                    fontFamily: "'Cascadia Code', monospace", whiteSpace: 'pre-wrap',
                    border: '1px solid var(--color-primary-light-3)',
                  }}>
                    {row.proposed_content}
                  </pre>
                </div>
              </div>
            )}
          />
        </Card>
      )}
    </div>
  )
}
```

- [ ] **Step 2: 注册路由**

```typescript
{ path: 'skill-proposals', Component: SkillProposalsPage },
```

- [ ] **Step 3: Commit**

```bash
git add src/renderer/pages/skills/SkillProposalsPage.tsx src/renderer/router.tsx
git commit -m "feat(skill): add SkillProposalsPage for review queue"
```

---

### Task 14: 最终集成测试

- [ ] **Step 1: 运行全部 Skill 测试**

Run: `npx vitest run tests/unit/skill/`
Expected: ALL PASS

- [ ] **Step 2: 运行完整 typecheck**

Run: `npm run typecheck`
Expected: 无错误

- [ ] **Step 3: 启动开发模式验证**

Run: `npm run dev`
Expected: 应用启动，能看到 Skill 页面入口，能创建/编辑/查看 Skill

- [ ] **Step 4: 最终 Commit**

```bash
git add -A
git commit -m "feat(skill): complete skill system with UI, versioning, and proposals"
```
