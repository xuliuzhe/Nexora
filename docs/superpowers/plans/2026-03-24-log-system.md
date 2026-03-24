# 日志系统实施计划

> **For agentic workers:** REQUIRED: Use superpowers:subagent-driven-development (if subagents available) or superpowers:executing-plans to implement this plan. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 统一 Trace/Span 链路追踪系统，取代现有双轨制（TaskLog + AgentLogger），持久化到数据库，前端可查完整执行链路。

**Architecture:** 新建 traces/spans 表，TraceLogger 服务取代 AgentLogger，在 BaseAgent 中集成 span 创建，IPC bridge 提供查询/导出接口，前端重构日志页面为 Trace 列表 + Span 树形详情。

**Tech Stack:** TypeScript, better-sqlite3, Electron IPC, React 19, Arco Design, SWR

**Spec:** `docs/superpowers/specs/2026-03-24-agent-skill-log-redesign.md` Section 4

**依赖:** Plan 1（Skill 系统，schema v5）必须先落地

---

## File Structure

### 新建文件
- `src/main/database/repositories/traceRepo.ts` — Trace 仓储
- `src/main/database/repositories/spanRepo.ts` — Span 仓储
- `src/main/log/TraceLogger.ts` — TraceLogger 服务（取代 AgentLogger）
- `src/main/bridge/traceBridge.ts` — Trace/Span IPC bridge
- `src/renderer/pages/logs/TraceListPage.tsx` — Trace 列表页（取代 LogsPage）
- `src/renderer/pages/logs/TraceDetailPage.tsx` — Trace 详情页（Span 树 + I/O 面板）
- `src/renderer/pages/logs/CostAnalysisPage.tsx` — 成本分析页
- `src/renderer/hooks/useTraces.ts` — Trace 相关 hooks
- `tests/unit/log/traceRepo.test.ts`
- `tests/unit/log/spanRepo.test.ts`
- `tests/unit/log/traceLogger.test.ts`

### 修改文件
- `src/main/database/schema.ts` — SCHEMA_VERSION 升至 6，新增 traces/spans DDL
- `src/main/database/migrations.ts` — v5→v6 迁移（task_logs 数据迁移）
- `src/shared/ipcChannels.ts` — 新增 TRACE/SPAN/COST IPC 通道 + 事件
- `src/main/agent/BaseAgent.ts` — AgentLogger.log() 改为 TraceLogger.span()
- `src/main/bootstrap.ts` — 注册 traceRepo/spanRepo、traceBridge
- `src/preload.ts` — 新增 trace 事件监听
- `src/renderer/router.tsx` — 替换日志路由
- `src/renderer/hooks/index.ts` — 导出新 hooks

---

## Chunk 1: 数据库层

### Task 1: Schema 和迁移

**Files:**
- Modify: `src/main/database/schema.ts`
- Modify: `src/main/database/migrations.ts`

- [ ] **Step 1: 更新 schema.ts**

将 `SCHEMA_VERSION` 从 5 改为 6。在 `CREATE_TABLES` 末尾追加：

```sql
CREATE TABLE IF NOT EXISTS traces (
  id TEXT PRIMARY KEY,
  conversation_id TEXT,
  room_id TEXT,
  agent_name TEXT,
  user_id TEXT NOT NULL,
  workspace_id TEXT,
  input_text TEXT,
  output_text TEXT,
  status TEXT DEFAULT 'running',
  total_duration_ms INTEGER,
  total_prompt_tokens INTEGER DEFAULT 0,
  total_completion_tokens INTEGER DEFAULT 0,
  created_at INTEGER DEFAULT (unixepoch()),
  completed_at INTEGER
);

CREATE TABLE IF NOT EXISTS spans (
  id TEXT PRIMARY KEY,
  trace_id TEXT NOT NULL,
  parent_span_id TEXT,
  seq INTEGER DEFAULT 0,
  agent_name TEXT NOT NULL,
  span_type TEXT NOT NULL,
  name TEXT NOT NULL,
  input TEXT,
  output TEXT,
  status TEXT DEFAULT 'running',
  duration_ms INTEGER,
  prompt_tokens INTEGER DEFAULT 0,
  completion_tokens INTEGER DEFAULT 0,
  metadata TEXT,
  created_at INTEGER DEFAULT (unixepoch()),
  completed_at INTEGER,
  FOREIGN KEY (trace_id) REFERENCES traces(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_span_trace ON spans(trace_id, seq);
CREATE INDEX IF NOT EXISTS idx_span_agent ON spans(agent_name, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_trace_room ON traces(room_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_trace_user ON traces(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_trace_workspace ON traces(workspace_id, created_at DESC);
```

- [ ] **Step 2: 新增 migrateV5ToV6 到 migrations.ts**

```typescript
function migrateV5ToV6(db: Database.Database): void {
  const log = createChildLogger('migrations')
  log.info('Running migration v5 → v6: Trace/Span logging system')

  const migrate = db.transaction(() => {
    // 1. 创建 traces 和 spans 表
    db.exec(`CREATE TABLE IF NOT EXISTS traces (
      id TEXT PRIMARY KEY, conversation_id TEXT, room_id TEXT,
      agent_name TEXT, user_id TEXT NOT NULL, workspace_id TEXT,
      input_text TEXT, output_text TEXT,
      status TEXT DEFAULT 'running',
      total_duration_ms INTEGER,
      total_prompt_tokens INTEGER DEFAULT 0,
      total_completion_tokens INTEGER DEFAULT 0,
      created_at INTEGER DEFAULT (unixepoch()), completed_at INTEGER
    )`)

    db.exec(`CREATE TABLE IF NOT EXISTS spans (
      id TEXT PRIMARY KEY, trace_id TEXT NOT NULL, parent_span_id TEXT,
      seq INTEGER DEFAULT 0, agent_name TEXT NOT NULL,
      span_type TEXT NOT NULL, name TEXT NOT NULL,
      input TEXT, output TEXT,
      status TEXT DEFAULT 'running', duration_ms INTEGER,
      prompt_tokens INTEGER DEFAULT 0, completion_tokens INTEGER DEFAULT 0,
      metadata TEXT,
      created_at INTEGER DEFAULT (unixepoch()), completed_at INTEGER,
      FOREIGN KEY (trace_id) REFERENCES traces(id) ON DELETE CASCADE
    )`)

    // 2. 索引
    db.exec(`CREATE INDEX IF NOT EXISTS idx_span_trace ON spans(trace_id, seq)`)
    db.exec(`CREATE INDEX IF NOT EXISTS idx_span_agent ON spans(agent_name, created_at DESC)`)
    db.exec(`CREATE INDEX IF NOT EXISTS idx_trace_room ON traces(room_id, created_at DESC)`)
    db.exec(`CREATE INDEX IF NOT EXISTS idx_trace_user ON traces(user_id, created_at DESC)`)
    db.exec(`CREATE INDEX IF NOT EXISTS idx_trace_workspace ON traces(workspace_id, created_at DESC)`)

    // 3. 迁移 task_logs → traces + spans
    const oldLogs = db.prepare('SELECT * FROM task_logs').all() as any[]
    const insertTrace = db.prepare(`INSERT INTO traces
      (id, conversation_id, agent_name, user_id, workspace_id,
       input_text, output_text, status, total_duration_ms,
       total_prompt_tokens, total_completion_tokens, created_at, completed_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
    const insertSpan = db.prepare(`INSERT INTO spans
      (id, trace_id, parent_span_id, seq, agent_name, span_type, name,
       input, output, status, duration_ms, prompt_tokens, completion_tokens,
       metadata, created_at, completed_at)
      VALUES (?, ?, ?, 0, ?, 'agent_run', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)

    for (const row of oldLogs) {
      const createdAtInt = row.created_at ? Math.floor(new Date(row.created_at).getTime() / 1000) : null
      const completedAtInt = row.completed_at ? Math.floor(new Date(row.completed_at).getTime() / 1000) : null
      // task_type, llm_model, plan_step_id → spans.metadata
      const metadata = JSON.stringify({
        task_type: row.task_type, llm_model: row.llm_model,
        plan_step_id: row.plan_step_id, agent_layer: row.agent_layer
      })

      insertTrace.run(
        row.id, row.conversation_id, row.agent_name, row.user_id, row.workspace_id,
        row.input_summary, row.output_summary, row.status,
        row.duration_ms, row.prompt_tokens, row.completion_tokens,
        createdAtInt, completedAtInt
      )

      const spanId = randomUUID()
      insertSpan.run(
        spanId, row.id, row.parent_task_id, row.agent_name,
        `${row.agent_name}: ${(row.task_type || 'task').slice(0, 80)}`,
        row.input_summary, row.output_summary, row.status,
        row.duration_ms, row.prompt_tokens, row.completion_tokens,
        metadata, createdAtInt, completedAtInt
      )
    }

    // 4. 重命名旧表
    db.exec(`ALTER TABLE task_logs RENAME TO _legacy_task_logs`)

    db.prepare('UPDATE schema_version SET version = 6').run()
  })

  migrate()
  log.info('Migration v5 → v6 completed')
}
```

在 `runMigrations` 中添加：`if (currentVersion < 6) migrateV5ToV6(db)`

- [ ] **Step 3: typecheck**

Run: `npx tsc --noEmit -p tsconfig.node.json`

- [ ] **Step 4: Commit**

```bash
git add src/main/database/schema.ts src/main/database/migrations.ts
git commit -m "feat(log): add traces/spans tables and v5→v6 migration"
```

---

### Task 2: Trace 仓储

**Files:**
- Create: `src/main/database/repositories/traceRepo.ts`
- Create: `tests/unit/log/traceRepo.test.ts`

- [ ] **Step 1: 写失败测试**

```typescript
// tests/unit/log/traceRepo.test.ts
import { describe, it, expect, beforeEach } from 'vitest'
import Database from 'better-sqlite3'
import { createTraceRepo, type TraceRow } from '@main/database/repositories/traceRepo'

function createTestDb(): Database.Database {
  const db = new Database(':memory:')
  db.exec(`CREATE TABLE traces (
    id TEXT PRIMARY KEY, conversation_id TEXT, room_id TEXT,
    agent_name TEXT, user_id TEXT NOT NULL, workspace_id TEXT,
    input_text TEXT, output_text TEXT, status TEXT DEFAULT 'running',
    total_duration_ms INTEGER, total_prompt_tokens INTEGER DEFAULT 0,
    total_completion_tokens INTEGER DEFAULT 0,
    created_at INTEGER DEFAULT (unixepoch()), completed_at INTEGER
  )`)
  return db
}

describe('traceRepo', () => {
  let db: Database.Database
  let repo: ReturnType<typeof createTraceRepo>

  beforeEach(() => { db = createTestDb(); repo = createTraceRepo(db) })

  it('should create and retrieve a trace', () => {
    const t = repo.create({ userId: 'u1', workspaceId: 'ws1', agentName: 'TestAgent', inputText: 'hello' })
    expect(t.status).toBe('running')
    expect(t.agent_name).toBe('TestAgent')
    const found = repo.getById(t.id)
    expect(found).toBeDefined()
  })

  it('should complete a trace', () => {
    const t = repo.create({ userId: 'u1', agentName: 'A', inputText: 'hi' })
    repo.complete(t.id, { status: 'completed', outputText: 'done', totalDurationMs: 500, totalPromptTokens: 10, totalCompletionTokens: 20 })
    const updated = repo.getById(t.id)!
    expect(updated.status).toBe('completed')
    expect(updated.output_text).toBe('done')
    expect(updated.total_duration_ms).toBe(500)
  })

  it('should list by workspace with pagination', () => {
    for (let i = 0; i < 5; i++) repo.create({ userId: 'u1', workspaceId: 'ws1', agentName: 'A', inputText: `q${i}` })
    const page = repo.list({ workspaceId: 'ws1', limit: 3 })
    expect(page).toHaveLength(3)
  })
})
```

- [ ] **Step 2: 运行确认失败**

Run: `npx vitest run tests/unit/log/traceRepo.test.ts`

- [ ] **Step 3: 实现 traceRepo.ts**

```typescript
// src/main/database/repositories/traceRepo.ts
import type Database from 'better-sqlite3'
import { randomUUID } from 'crypto'

export interface TraceRow {
  id: string; conversation_id: string | null; room_id: string | null
  agent_name: string | null; user_id: string; workspace_id: string | null
  input_text: string | null; output_text: string | null
  status: string; total_duration_ms: number | null
  total_prompt_tokens: number; total_completion_tokens: number
  created_at: number; completed_at: number | null
}

interface CreateTraceData {
  userId: string; workspaceId?: string; conversationId?: string
  roomId?: string; agentName?: string; inputText?: string
}

interface CompleteTraceData {
  status: 'completed' | 'failed' | 'cancelled'
  outputText?: string; totalDurationMs?: number
  totalPromptTokens?: number; totalCompletionTokens?: number
}

interface ListFilter {
  workspaceId?: string; agentName?: string; status?: string
  roomId?: string; limit?: number; offset?: number
}

export function createTraceRepo(db: Database.Database) {
  return {
    create(data: CreateTraceData): TraceRow {
      const id = randomUUID()
      db.prepare(`INSERT INTO traces (id, user_id, workspace_id, conversation_id, room_id, agent_name, input_text)
        VALUES (?, ?, ?, ?, ?, ?, ?)`)
        .run(id, data.userId, data.workspaceId ?? null, data.conversationId ?? null,
             data.roomId ?? null, data.agentName ?? null, data.inputText ?? null)
      return db.prepare('SELECT * FROM traces WHERE id = ?').get(id) as TraceRow
    },

    getById(id: string): TraceRow | undefined {
      return db.prepare('SELECT * FROM traces WHERE id = ?').get(id) as TraceRow | undefined
    },

    complete(id: string, data: CompleteTraceData): void {
      const sets = ['status = ?', 'completed_at = unixepoch()']
      const values: unknown[] = [data.status]
      if (data.outputText !== undefined) { sets.push('output_text = ?'); values.push(data.outputText) }
      if (data.totalDurationMs !== undefined) { sets.push('total_duration_ms = ?'); values.push(data.totalDurationMs) }
      if (data.totalPromptTokens !== undefined) { sets.push('total_prompt_tokens = ?'); values.push(data.totalPromptTokens) }
      if (data.totalCompletionTokens !== undefined) { sets.push('total_completion_tokens = ?'); values.push(data.totalCompletionTokens) }
      values.push(id)
      db.prepare(`UPDATE traces SET ${sets.join(', ')} WHERE id = ?`).run(...values)
    },

    list(filter: ListFilter = {}): TraceRow[] {
      const wheres: string[] = []
      const values: unknown[] = []
      if (filter.workspaceId) { wheres.push('workspace_id = ?'); values.push(filter.workspaceId) }
      if (filter.agentName) { wheres.push('agent_name = ?'); values.push(filter.agentName) }
      if (filter.status) { wheres.push('status = ?'); values.push(filter.status) }
      if (filter.roomId) { wheres.push('room_id = ?'); values.push(filter.roomId) }

      const where = wheres.length > 0 ? `WHERE ${wheres.join(' AND ')}` : ''
      const limit = filter.limit ?? 50
      const offset = filter.offset ?? 0
      return db.prepare(`SELECT * FROM traces ${where} ORDER BY created_at DESC LIMIT ? OFFSET ?`)
        .all(...values, limit, offset) as TraceRow[]
    },

    costSummary(workspaceId?: string): { totalPrompt: number; totalCompletion: number; byAgent: Record<string, { prompt: number; completion: number }> } {
      const where = workspaceId ? 'WHERE workspace_id = ? AND created_at >= unixepoch() - 86400' : 'WHERE created_at >= unixepoch() - 86400'
      const args = workspaceId ? [workspaceId] : []
      const rows = db.prepare(`SELECT agent_name, SUM(total_prompt_tokens) as p, SUM(total_completion_tokens) as c FROM traces ${where} GROUP BY agent_name`).all(...args) as any[]
      let totalPrompt = 0, totalCompletion = 0
      const byAgent: Record<string, { prompt: number; completion: number }> = {}
      for (const r of rows) {
        totalPrompt += r.p || 0; totalCompletion += r.c || 0
        if (r.agent_name) byAgent[r.agent_name] = { prompt: r.p || 0, completion: r.c || 0 }
      }
      return { totalPrompt, totalCompletion, byAgent }
    },
  }
}
```

- [ ] **Step 4: 运行测试确认通过**

Run: `npx vitest run tests/unit/log/traceRepo.test.ts`

- [ ] **Step 5: Commit**

```bash
git add src/main/database/repositories/traceRepo.ts tests/unit/log/traceRepo.test.ts
git commit -m "feat(log): add traceRepo with CRUD, list, and cost summary"
```

---

### Task 3: Span 仓储

**Files:**
- Create: `src/main/database/repositories/spanRepo.ts`
- Create: `tests/unit/log/spanRepo.test.ts`

- [ ] **Step 1: 写失败测试**

```typescript
// tests/unit/log/spanRepo.test.ts
import { describe, it, expect, beforeEach } from 'vitest'
import Database from 'better-sqlite3'
import { createSpanRepo } from '@main/database/repositories/spanRepo'
import { randomUUID } from 'crypto'

function createTestDb(): Database.Database {
  const db = new Database(':memory:')
  db.exec(`CREATE TABLE traces (id TEXT PRIMARY KEY, conversation_id TEXT, room_id TEXT, agent_name TEXT, user_id TEXT NOT NULL, workspace_id TEXT, input_text TEXT, output_text TEXT, status TEXT DEFAULT 'running', total_duration_ms INTEGER, total_prompt_tokens INTEGER DEFAULT 0, total_completion_tokens INTEGER DEFAULT 0, created_at INTEGER DEFAULT (unixepoch()), completed_at INTEGER)`)
  db.exec(`CREATE TABLE spans (id TEXT PRIMARY KEY, trace_id TEXT NOT NULL, parent_span_id TEXT, seq INTEGER DEFAULT 0, agent_name TEXT NOT NULL, span_type TEXT NOT NULL, name TEXT NOT NULL, input TEXT, output TEXT, status TEXT DEFAULT 'running', duration_ms INTEGER, prompt_tokens INTEGER DEFAULT 0, completion_tokens INTEGER DEFAULT 0, metadata TEXT, created_at INTEGER DEFAULT (unixepoch()), completed_at INTEGER, FOREIGN KEY (trace_id) REFERENCES traces(id) ON DELETE CASCADE)`)
  return db
}

describe('spanRepo', () => {
  let db: Database.Database
  let repo: ReturnType<typeof createSpanRepo>
  let traceId: string

  beforeEach(() => {
    db = createTestDb(); repo = createSpanRepo(db)
    traceId = randomUUID()
    db.prepare('INSERT INTO traces (id, user_id) VALUES (?, ?)').run(traceId, 'u1')
  })

  it('should create a span', () => {
    const s = repo.create({ traceId, agentName: 'A', spanType: 'llm_call', name: 'classify', input: 'hi' })
    expect(s.span_type).toBe('llm_call')
    expect(s.status).toBe('running')
  })

  it('should complete a span', () => {
    const s = repo.create({ traceId, agentName: 'A', spanType: 'tool_call', name: 'run_command' })
    repo.complete(s.id, { status: 'completed', output: 'ok', durationMs: 100, promptTokens: 5, completionTokens: 10 })
    const updated = repo.getById(s.id)!
    expect(updated.status).toBe('completed')
    expect(updated.duration_ms).toBe(100)
  })

  it('should list spans by trace in seq order', () => {
    repo.create({ traceId, agentName: 'A', spanType: 'llm_call', name: 's1', seq: 0 })
    repo.create({ traceId, agentName: 'A', spanType: 'tool_call', name: 's2', seq: 1 })
    repo.create({ traceId, agentName: 'A', spanType: 'llm_call', name: 's3', seq: 2 })
    const spans = repo.listByTrace(traceId)
    expect(spans).toHaveLength(3)
    expect(spans[0].name).toBe('s1')
    expect(spans[2].name).toBe('s3')
  })
})
```

- [ ] **Step 2: 运行确认失败**

Run: `npx vitest run tests/unit/log/spanRepo.test.ts`

- [ ] **Step 3: 实现 spanRepo.ts**

```typescript
// src/main/database/repositories/spanRepo.ts
import type Database from 'better-sqlite3'
import { randomUUID } from 'crypto'

export interface SpanRow {
  id: string; trace_id: string; parent_span_id: string | null; seq: number
  agent_name: string; span_type: string; name: string
  input: string | null; output: string | null
  status: string; duration_ms: number | null
  prompt_tokens: number; completion_tokens: number
  metadata: string | null; created_at: number; completed_at: number | null
}

interface CreateSpanData {
  traceId: string; parentSpanId?: string; seq?: number
  agentName: string; spanType: string; name: string; input?: string
}

interface CompleteSpanData {
  status: 'completed' | 'failed' | 'cancelled'
  output?: string; durationMs?: number
  promptTokens?: number; completionTokens?: number; metadata?: Record<string, unknown>
}

export function createSpanRepo(db: Database.Database) {
  return {
    create(data: CreateSpanData): SpanRow {
      const id = randomUUID()
      const seq = data.seq ?? this.nextSeq(data.traceId, data.parentSpanId)
      db.prepare(`INSERT INTO spans (id, trace_id, parent_span_id, seq, agent_name, span_type, name, input)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)`)
        .run(id, data.traceId, data.parentSpanId ?? null, seq, data.agentName, data.spanType, data.name, data.input ?? null)
      return db.prepare('SELECT * FROM spans WHERE id = ?').get(id) as SpanRow
    },

    getById(id: string): SpanRow | undefined {
      return db.prepare('SELECT * FROM spans WHERE id = ?').get(id) as SpanRow | undefined
    },

    complete(id: string, data: CompleteSpanData): void {
      const sets = ['status = ?', 'completed_at = unixepoch()']
      const values: unknown[] = [data.status]
      if (data.output !== undefined) { sets.push('output = ?'); values.push(data.output) }
      if (data.durationMs !== undefined) { sets.push('duration_ms = ?'); values.push(data.durationMs) }
      if (data.promptTokens !== undefined) { sets.push('prompt_tokens = ?'); values.push(data.promptTokens) }
      if (data.completionTokens !== undefined) { sets.push('completion_tokens = ?'); values.push(data.completionTokens) }
      if (data.metadata !== undefined) { sets.push('metadata = ?'); values.push(JSON.stringify(data.metadata)) }
      values.push(id)
      db.prepare(`UPDATE spans SET ${sets.join(', ')} WHERE id = ?`).run(...values)
    },

    listByTrace(traceId: string): SpanRow[] {
      return db.prepare('SELECT * FROM spans WHERE trace_id = ? ORDER BY seq').all(traceId) as SpanRow[]
    },

    nextSeq(traceId: string, parentSpanId?: string): number {
      const where = parentSpanId
        ? 'WHERE trace_id = ? AND parent_span_id = ?'
        : 'WHERE trace_id = ? AND parent_span_id IS NULL'
      const args = parentSpanId ? [traceId, parentSpanId] : [traceId]
      const row = db.prepare(`SELECT MAX(seq) as maxSeq FROM spans ${where}`).get(...args) as any
      return (row?.maxSeq ?? -1) + 1
    },
  }
}
```

- [ ] **Step 4: 运行测试确认通过**

Run: `npx vitest run tests/unit/log/spanRepo.test.ts`

- [ ] **Step 5: Commit**

```bash
git add src/main/database/repositories/spanRepo.ts tests/unit/log/spanRepo.test.ts
git commit -m "feat(log): add spanRepo with create, complete, and tree listing"
```

---

## Chunk 2: 后端服务（TraceLogger、IPC Bridge、Bootstrap）

### Task 4: IPC 通道常量

**Files:**
- Modify: `src/shared/ipcChannels.ts`

- [ ] **Step 1: 新增 Trace/Span IPC 通道和事件**

```typescript
  // Trace/Span 日志
  TRACE_LIST: 'trace:list',
  TRACE_GET: 'trace:get',
  TRACE_EXPORT: 'trace:export',
  SPAN_DETAIL: 'span:detail',
  COST_ANALYSIS: 'cost:analysis',

  // 实时事件
  EVENT_TRACE_UPDATE: 'event:trace:update',
  EVENT_SPAN_UPDATE: 'event:span:update',
```

- [ ] **Step 2: Commit**

```bash
git add src/shared/ipcChannels.ts
git commit -m "feat(log): add trace/span IPC channel constants"
```

---

### Task 5: TraceLogger 服务

**Files:**
- Create: `src/main/log/TraceLogger.ts`
- Create: `tests/unit/log/traceLogger.test.ts`

- [ ] **Step 1: 写失败测试**

```typescript
// tests/unit/log/traceLogger.test.ts
import { describe, it, expect, beforeEach } from 'vitest'
import Database from 'better-sqlite3'
import { TraceLogger } from '@main/log/TraceLogger'
import { createTraceRepo } from '@main/database/repositories/traceRepo'
import { createSpanRepo } from '@main/database/repositories/spanRepo'

function createTestDb(): Database.Database {
  const db = new Database(':memory:')
  db.exec(`CREATE TABLE traces (id TEXT PRIMARY KEY, conversation_id TEXT, room_id TEXT, agent_name TEXT, user_id TEXT NOT NULL, workspace_id TEXT, input_text TEXT, output_text TEXT, status TEXT DEFAULT 'running', total_duration_ms INTEGER, total_prompt_tokens INTEGER DEFAULT 0, total_completion_tokens INTEGER DEFAULT 0, created_at INTEGER DEFAULT (unixepoch()), completed_at INTEGER)`)
  db.exec(`CREATE TABLE spans (id TEXT PRIMARY KEY, trace_id TEXT NOT NULL, parent_span_id TEXT, seq INTEGER DEFAULT 0, agent_name TEXT NOT NULL, span_type TEXT NOT NULL, name TEXT NOT NULL, input TEXT, output TEXT, status TEXT DEFAULT 'running', duration_ms INTEGER, prompt_tokens INTEGER DEFAULT 0, completion_tokens INTEGER DEFAULT 0, metadata TEXT, created_at INTEGER DEFAULT (unixepoch()), completed_at INTEGER, FOREIGN KEY (trace_id) REFERENCES traces(id) ON DELETE CASCADE)`)
  return db
}

describe('TraceLogger', () => {
  let logger: TraceLogger

  beforeEach(() => {
    const db = createTestDb()
    logger = new TraceLogger(createTraceRepo(db), createSpanRepo(db))
  })

  it('should start a trace and return traceId', () => {
    const traceId = logger.startTrace({ userId: 'u1', agentName: 'Director', inputText: 'hello' })
    expect(traceId).toBeDefined()
    expect(typeof traceId).toBe('string')
  })

  it('should start and complete a span', () => {
    const traceId = logger.startTrace({ userId: 'u1', agentName: 'A', inputText: 'hi' })
    const spanId = logger.startSpan(traceId, { agentName: 'A', spanType: 'llm_call', name: 'classify', input: 'hi' })
    logger.endSpan(spanId, { status: 'completed', output: 'research', promptTokens: 10, completionTokens: 5 })

    const span = logger.getSpan(spanId)
    expect(span).toBeDefined()
    expect(span!.status).toBe('completed')
  })

  it('should complete a trace with aggregated tokens', () => {
    const traceId = logger.startTrace({ userId: 'u1', agentName: 'A', inputText: 'test' })
    const s1 = logger.startSpan(traceId, { agentName: 'A', spanType: 'llm_call', name: 'call1' })
    logger.endSpan(s1, { status: 'completed', promptTokens: 10, completionTokens: 20 })
    const s2 = logger.startSpan(traceId, { agentName: 'A', spanType: 'llm_call', name: 'call2' })
    logger.endSpan(s2, { status: 'completed', promptTokens: 5, completionTokens: 15 })

    logger.endTrace(traceId, { status: 'completed', outputText: 'done' })
    const trace = logger.getTrace(traceId)
    expect(trace!.status).toBe('completed')
    expect(trace!.total_prompt_tokens).toBe(15)
    expect(trace!.total_completion_tokens).toBe(35)
  })

  it('should emit events on span updates', () => {
    const events: any[] = []
    logger.onSpanUpdate((span) => events.push(span))

    const traceId = logger.startTrace({ userId: 'u1', agentName: 'A', inputText: 'x' })
    logger.startSpan(traceId, { agentName: 'A', spanType: 'tool_call', name: 'run' })

    expect(events).toHaveLength(1)
    expect(events[0].span_type).toBe('tool_call')
  })
})
```

- [ ] **Step 2: 运行确认失败**

Run: `npx vitest run tests/unit/log/traceLogger.test.ts`

- [ ] **Step 3: 实现 TraceLogger.ts**

```typescript
// src/main/log/TraceLogger.ts
import type { createTraceRepo } from '../database/repositories/traceRepo'
import type { createSpanRepo } from '../database/repositories/spanRepo'
import type { SpanRow } from '../database/repositories/spanRepo'
import type { TraceRow } from '../database/repositories/traceRepo'

type TraceRepo = ReturnType<typeof createTraceRepo>
type SpanRepo = ReturnType<typeof createSpanRepo>

interface StartTraceData {
  userId: string; workspaceId?: string; conversationId?: string
  roomId?: string; agentName?: string; inputText?: string
}

interface StartSpanData {
  agentName: string; spanType: string; name: string
  input?: string; parentSpanId?: string
}

interface EndSpanData {
  status: 'completed' | 'failed' | 'cancelled'
  output?: string; durationMs?: number
  promptTokens?: number; completionTokens?: number
  metadata?: Record<string, unknown>
}

interface EndTraceData {
  status: 'completed' | 'failed' | 'cancelled'
  outputText?: string
}

export class TraceLogger {
  private traceRepo: TraceRepo
  private spanRepo: SpanRepo
  private spanListeners: Array<(span: SpanRow) => void> = []
  private traceListeners: Array<(trace: TraceRow) => void> = []
  // 跟踪每个 trace 的累计 token
  private traceTokens = new Map<string, { prompt: number; completion: number }>()
  private spanStartTimes = new Map<string, number>()

  constructor(traceRepo: TraceRepo, spanRepo: SpanRepo) {
    this.traceRepo = traceRepo
    this.spanRepo = spanRepo
  }

  startTrace(data: StartTraceData): string {
    const trace = this.traceRepo.create(data)
    this.traceTokens.set(trace.id, { prompt: 0, completion: 0 })
    return trace.id
  }

  startSpan(traceId: string, data: StartSpanData): string {
    const span = this.spanRepo.create({ traceId, ...data })
    this.spanStartTimes.set(span.id, Date.now())
    for (const listener of this.spanListeners) {
      try { listener(span) } catch { /* ignore */ }
    }
    return span.id
  }

  endSpan(spanId: string, data: EndSpanData): void {
    const startTime = this.spanStartTimes.get(spanId)
    const durationMs = data.durationMs ?? (startTime ? Date.now() - startTime : undefined)
    this.spanRepo.complete(spanId, { ...data, durationMs })
    this.spanStartTimes.delete(spanId)

    // 累计 token 到 trace
    const span = this.spanRepo.getById(spanId)
    if (span) {
      const tokens = this.traceTokens.get(span.trace_id)
      if (tokens) {
        tokens.prompt += data.promptTokens ?? 0
        tokens.completion += data.completionTokens ?? 0
      }
      for (const listener of this.spanListeners) {
        try { listener(span) } catch { /* ignore */ }
      }
    }
  }

  endTrace(traceId: string, data: EndTraceData): void {
    const tokens = this.traceTokens.get(traceId) ?? { prompt: 0, completion: 0 }
    const trace = this.traceRepo.getById(traceId)
    const durationMs = trace ? Math.floor(Date.now() / 1000) - trace.created_at : undefined
    this.traceRepo.complete(traceId, {
      ...data,
      totalDurationMs: durationMs ? durationMs * 1000 : undefined,
      totalPromptTokens: tokens.prompt,
      totalCompletionTokens: tokens.completion,
    })
    this.traceTokens.delete(traceId)

    const updated = this.traceRepo.getById(traceId)
    if (updated) {
      for (const listener of this.traceListeners) {
        try { listener(updated) } catch { /* ignore */ }
      }
    }
  }

  getTrace(traceId: string): TraceRow | undefined {
    return this.traceRepo.getById(traceId)
  }

  getSpan(spanId: string): SpanRow | undefined {
    return this.spanRepo.getById(spanId)
  }

  onSpanUpdate(listener: (span: SpanRow) => void): () => void {
    this.spanListeners.push(listener)
    return () => {
      const idx = this.spanListeners.indexOf(listener)
      if (idx >= 0) this.spanListeners.splice(idx, 1)
    }
  }

  onTraceUpdate(listener: (trace: TraceRow) => void): () => void {
    this.traceListeners.push(listener)
    return () => {
      const idx = this.traceListeners.indexOf(listener)
      if (idx >= 0) this.traceListeners.splice(idx, 1)
    }
  }
}
```

- [ ] **Step 4: 运行测试确认通过**

Run: `npx vitest run tests/unit/log/traceLogger.test.ts`

- [ ] **Step 5: Commit**

```bash
git add src/main/log/TraceLogger.ts tests/unit/log/traceLogger.test.ts
git commit -m "feat(log): add TraceLogger service with event emission"
```

---

### Task 6: Trace IPC Bridge

**Files:**
- Create: `src/main/bridge/traceBridge.ts`

- [ ] **Step 1: 实现 traceBridge.ts**

```typescript
// src/main/bridge/traceBridge.ts
import { ipcMain, BrowserWindow } from 'electron'
import { IPC } from '../../shared/ipcChannels'
import type { TraceLogger } from '../log/TraceLogger'
import type { createTraceRepo } from '../database/repositories/traceRepo'
import type { createSpanRepo } from '../database/repositories/spanRepo'

interface TraceBridgeDeps {
  traceRepo: ReturnType<typeof createTraceRepo>
  spanRepo: ReturnType<typeof createSpanRepo>
  traceLogger: TraceLogger
}

export function registerTraceBridge(deps: TraceBridgeDeps): void {
  const { traceRepo, spanRepo, traceLogger } = deps

  // 实时事件转发
  traceLogger.onSpanUpdate((span) => {
    try {
      for (const win of BrowserWindow.getAllWindows()) {
        if (!win.isDestroyed()) win.webContents.send(IPC.EVENT_SPAN_UPDATE, span)
      }
    } catch { /* non-electron env */ }
  })

  traceLogger.onTraceUpdate((trace) => {
    try {
      for (const win of BrowserWindow.getAllWindows()) {
        if (!win.isDestroyed()) win.webContents.send(IPC.EVENT_TRACE_UPDATE, trace)
      }
    } catch { /* non-electron env */ }
  })

  // 查询接口
  ipcMain.handle(IPC.TRACE_LIST, async (_e, filter?: {
    workspaceId?: string; agentName?: string; status?: string; roomId?: string; limit?: number; offset?: number
  }) => {
    return traceRepo.list(filter ?? {})
  })

  ipcMain.handle(IPC.TRACE_GET, async (_e, traceId: string) => {
    const trace = traceRepo.getById(traceId)
    if (!trace) return null
    const spans = spanRepo.listByTrace(traceId)
    return { trace, spans }
  })

  ipcMain.handle(IPC.SPAN_DETAIL, async (_e, spanId: string) => {
    return spanRepo.getById(spanId) ?? null
  })

  ipcMain.handle(IPC.COST_ANALYSIS, async (_e, workspaceId?: string) => {
    return traceRepo.costSummary(workspaceId)
  })

  ipcMain.handle(IPC.TRACE_EXPORT, async (_e, filter?: { workspaceId?: string; limit?: number }) => {
    const traces = traceRepo.list({ workspaceId: filter?.workspaceId, limit: filter?.limit ?? 500 })
    const result = []
    for (const t of traces) {
      const spans = spanRepo.listByTrace(t.id)
      result.push({ ...t, spans })
    }
    return JSON.stringify(result, null, 2)
  })
}
```

- [ ] **Step 2: Commit**

```bash
git add src/main/bridge/traceBridge.ts
git commit -m "feat(log): add traceBridge with query, export, and real-time events"
```

---

### Task 7: Bootstrap 集成

**Files:**
- Modify: `src/main/bootstrap.ts`

- [ ] **Step 1: 添加 imports 和实例化**

```typescript
// 新增 import:
import { createTraceRepo } from './database/repositories/traceRepo'
import { createSpanRepo } from './database/repositories/spanRepo'
import { TraceLogger } from './log/TraceLogger'
import { registerTraceBridge } from './bridge/traceBridge'

// 在 repos 创建后追加：
const traceRepo = createTraceRepo(db)
const spanRepo = createSpanRepo(db)
const traceLogger = new TraceLogger(traceRepo, spanRepo)
log.info('TraceLogger initialized')

// 在 registerAllBridges 后追加：
registerTraceBridge({ traceRepo, spanRepo, traceLogger })
```

- [ ] **Step 2: typecheck**

Run: `npx tsc --noEmit -p tsconfig.node.json`

- [ ] **Step 3: Commit**

```bash
git add src/main/bootstrap.ts
git commit -m "feat(log): integrate TraceLogger and traceBridge into bootstrap"
```

---

## Chunk 3: 前端 UI

### Task 8: Trace Hooks

**Files:**
- Create: `src/renderer/hooks/useTraces.ts`

- [ ] **Step 1: 创建 hooks**

```typescript
// src/renderer/hooks/useTraces.ts
import { useCallback } from 'react'
import { useIpc } from './useIpc'
import { IPC } from '../../shared/ipcChannels'

export function useTraceList(filter?: { workspaceId?: string; agentName?: string; status?: string }) {
  return useIpc<any[]>(IPC.TRACE_LIST, filter)
}

export function useTraceDetail(traceId: string | undefined) {
  return useIpc<{ trace: any; spans: any[] } | null>(
    traceId ? IPC.TRACE_GET : (null as any), traceId
  )
}

export function useCostAnalysis(workspaceId?: string) {
  return useIpc<{ totalPrompt: number; totalCompletion: number; byAgent: Record<string, any> }>(
    IPC.COST_ANALYSIS, workspaceId
  )
}

export function useTraceActions() {
  const exportTraces = useCallback(async (filter?: { workspaceId?: string; limit?: number }) => {
    return window.electronAPI.invoke(IPC.TRACE_EXPORT, filter) as Promise<string>
  }, [])

  return { exportTraces }
}
```

- [ ] **Step 2: 在 hooks/index.ts 导出**

- [ ] **Step 3: Commit**

```bash
git add src/renderer/hooks/useTraces.ts src/renderer/hooks/index.ts
git commit -m "feat(log): add frontend trace hooks"
```

---

### Task 9: Trace 列表页

**Files:**
- Create: `src/renderer/pages/logs/TraceListPage.tsx`

- [ ] **Step 1: 创建 TraceListPage**

```typescript
// src/renderer/pages/logs/TraceListPage.tsx
import { Card, Input, Select, Space, Table, Tag } from '@arco-design/web-react'
import { IconSearch, IconExport } from '@arco-design/web-react/icon'
import { Button } from '@arco-design/web-react'
import { useState } from 'react'
import { useNavigate } from 'react-router'
import { useTraceList, useCostAnalysis, useTraceActions } from '../../hooks'
import { LoadingState, ErrorState, EmptyState } from '../../components'

const statusMap: Record<string, { color: string; label: string }> = {
  running: { color: 'blue', label: '运行中' },
  completed: { color: 'green', label: '已完成' },
  failed: { color: 'red', label: '失败' },
  cancelled: { color: 'orange', label: '已取消' },
}

export default function TraceListPage() {
  const navigate = useNavigate()
  const [filter, setFilter] = useState<{ agentName?: string; status?: string }>({})
  const { data: traces, loading, error, refresh } = useTraceList(filter)
  const { data: cost } = useCostAnalysis()
  const { exportTraces } = useTraceActions()

  if (loading) return <LoadingState />
  if (error) return <ErrorState message={error.message} onRetry={refresh} />

  const handleExport = async () => {
    const json = await exportTraces({ limit: 200 })
    const blob = new Blob([json], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url; a.download = 'traces-export.json'; a.click()
    URL.revokeObjectURL(url)
  }

  const columns = [
    {
      title: '状态', dataIndex: 'status', width: 80,
      render: (s: string) => <Tag color={statusMap[s]?.color ?? 'gray'} size="small">{statusMap[s]?.label ?? s}</Tag>,
    },
    {
      title: 'Agent', dataIndex: 'agent_name', width: 120,
      render: (n: string) => <Tag color="arcoblue" size="small">{n || '-'}</Tag>,
    },
    { title: '输入', dataIndex: 'input_text', ellipsis: true, render: (t: string) => (t || '-').slice(0, 80) },
    {
      title: '耗时', dataIndex: 'total_duration_ms', width: 80,
      render: (ms: number | null) => ms != null ? (ms > 1000 ? `${(ms / 1000).toFixed(1)}s` : `${ms}ms`) : '-',
    },
    {
      title: 'Tokens', width: 120,
      render: (_: any, r: any) => `↑${r.total_prompt_tokens} ↓${r.total_completion_tokens}`,
    },
    {
      title: '时间', dataIndex: 'created_at', width: 160,
      render: (ts: number) => new Date(ts * 1000).toLocaleString('zh-CN'),
    },
  ]

  return (
    <div>
      {/* 成本摘要 */}
      {cost && (
        <Card style={{ marginBottom: 16 }}>
          <Space size="large">
            <span>今日 Token: ↑{cost.totalPrompt} ↓{cost.totalCompletion}</span>
            <span>总计: {cost.totalPrompt + cost.totalCompletion}</span>
          </Space>
        </Card>
      )}

      {/* 筛选栏 */}
      <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 16 }}>
        <Space>
          <Select placeholder="状态" allowClear style={{ width: 120 }}
            onChange={v => setFilter(f => ({ ...f, status: v }))}>
            {Object.entries(statusMap).map(([k, v]) => (
              <Select.Option key={k} value={k}>{v.label}</Select.Option>
            ))}
          </Select>
        </Space>
        <Button icon={<IconExport />} onClick={handleExport}>导出 JSON</Button>
      </div>

      {/* 列表 */}
      {(traces ?? []).length === 0 ? <EmptyState description="暂无 Trace 记录" /> : (
        <Card bodyStyle={{ padding: 0 }}>
          <Table
            columns={columns} data={traces ?? []} rowKey="id"
            pagination={{ pageSize: 20 }}
            onRow={(record) => ({ style: { cursor: 'pointer' }, onClick: () => navigate(`/logs/trace/${record.id}`) })}
          />
        </Card>
      )}
    </div>
  )
}
```

- [ ] **Step 2: 注册路由**（替换旧的 logs 路由）

```typescript
{ path: 'logs', Component: TraceListPage },
```

- [ ] **Step 3: Commit**

```bash
git add src/renderer/pages/logs/TraceListPage.tsx src/renderer/router.tsx
git commit -m "feat(log): add TraceListPage with filtering and export"
```

---

### Task 10: Trace 详情页

**Files:**
- Create: `src/renderer/pages/logs/TraceDetailPage.tsx`

- [ ] **Step 1: 创建 TraceDetailPage**

```typescript
// src/renderer/pages/logs/TraceDetailPage.tsx
import { Button, Card, Tag } from '@arco-design/web-react'
import { IconLeft } from '@arco-design/web-react/icon'
import { useState } from 'react'
import { useParams, useNavigate } from 'react-router'
import { useTraceDetail } from '../../hooks'
import { LoadingState, ErrorState } from '../../components'

const typeIcons: Record<string, string> = {
  agent_run: '🤖', llm_call: '🧠', tool_call: '🔧', skill_load: '📖', reflection: '💡',
}

const statusColors: Record<string, string> = {
  running: 'blue', completed: 'green', failed: 'red', cancelled: 'orange',
}

export default function TraceDetailPage() {
  const { traceId } = useParams<{ traceId: string }>()
  const navigate = useNavigate()
  const { data, loading, error, refresh } = useTraceDetail(traceId)
  const [selectedSpanId, setSelectedSpanId] = useState<string | null>(null)

  if (loading) return <LoadingState />
  if (error) return <ErrorState message={error.message} onRetry={refresh} />
  if (!data) return <ErrorState message="Trace 不存在" />

  const { trace, spans } = data
  const selectedSpan = spans.find((s: any) => s.id === selectedSpanId)

  // 构建树形结构
  const buildTree = (parentId: string | null): any[] => {
    return spans
      .filter((s: any) => (s.parent_span_id ?? null) === parentId)
      .sort((a: any, b: any) => a.seq - b.seq)
      .map((s: any) => ({ ...s, children: buildTree(s.id) }))
  }
  const tree = buildTree(null)

  const renderSpan = (span: any, depth: number): JSX.Element => (
    <div key={span.id}>
      <div
        onClick={() => setSelectedSpanId(span.id === selectedSpanId ? null : span.id)}
        style={{
          display: 'flex', alignItems: 'center', gap: 8,
          padding: '6px 8px', paddingLeft: depth * 24 + 8,
          cursor: 'pointer', borderRadius: 4,
          background: span.id === selectedSpanId ? 'var(--color-fill-2)' : 'transparent',
        }}
      >
        <span>{typeIcons[span.span_type] ?? '📋'}</span>
        <span style={{ fontWeight: 500, flex: 1 }}>{span.name}</span>
        <Tag color={statusColors[span.status] ?? 'gray'} size="small">{span.status}</Tag>
        {span.duration_ms != null && <span style={{ fontSize: 12, color: 'var(--color-text-3)' }}>
          {span.duration_ms > 1000 ? `${(span.duration_ms / 1000).toFixed(1)}s` : `${span.duration_ms}ms`}
        </span>}
        {(span.prompt_tokens > 0 || span.completion_tokens > 0) && (
          <span style={{ fontSize: 12, color: 'var(--color-text-3)' }}>
            ↑{span.prompt_tokens} ↓{span.completion_tokens}
          </span>
        )}
      </div>
      {span.children?.map((child: any) => renderSpan(child, depth + 1))}
    </div>
  )

  return (
    <div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 16 }}>
        <Button icon={<IconLeft />} onClick={() => navigate('/logs')} />
        <h2 style={{ margin: 0 }}>Trace 详情</h2>
        <Tag color={statusColors[trace.status]} size="small">{trace.status}</Tag>
        <span style={{ fontSize: 13, color: 'var(--color-text-3)' }}>
          {trace.agent_name} · ↑{trace.total_prompt_tokens} ↓{trace.total_completion_tokens}
          {trace.total_duration_ms && ` · ${(trace.total_duration_ms / 1000).toFixed(1)}s`}
        </span>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: selectedSpan ? '1fr 1fr' : '1fr', gap: 16 }}>
        {/* 左侧：Span 树 */}
        <Card title="执行链路" bodyStyle={{ padding: 0 }}>
          <div style={{ fontFamily: "'Cascadia Code', monospace", fontSize: 13 }}>
            {tree.map((s: any) => renderSpan(s, 0))}
          </div>
        </Card>

        {/* 右侧：选中 Span 的详情 */}
        {selectedSpan && (
          <Card title={`${typeIcons[selectedSpan.span_type]} ${selectedSpan.name}`}>
            <div style={{ marginBottom: 12 }}>
              <strong>输入：</strong>
              <pre style={{
                maxHeight: 300, overflow: 'auto', padding: 8, margin: '4px 0 0',
                background: 'var(--color-fill-2)', borderRadius: 4, fontSize: 12,
                fontFamily: "'Cascadia Code', monospace", whiteSpace: 'pre-wrap',
              }}>
                {selectedSpan.input || '(空)'}
              </pre>
            </div>
            <div>
              <strong>输出：</strong>
              <pre style={{
                maxHeight: 300, overflow: 'auto', padding: 8, margin: '4px 0 0',
                background: 'var(--color-fill-2)', borderRadius: 4, fontSize: 12,
                fontFamily: "'Cascadia Code', monospace", whiteSpace: 'pre-wrap',
              }}>
                {selectedSpan.output || '(空)'}
              </pre>
            </div>
          </Card>
        )}
      </div>
    </div>
  )
}
```

- [ ] **Step 2: 注册路由**

```typescript
{ path: 'logs/trace/:traceId', Component: TraceDetailPage },
```

- [ ] **Step 3: Commit**

```bash
git add src/renderer/pages/logs/TraceDetailPage.tsx src/renderer/router.tsx
git commit -m "feat(log): add TraceDetailPage with span tree and I/O detail panel"
```

---

### Task 11: 最终集成

- [ ] **Step 1: 运行全部日志测试**

Run: `npx vitest run tests/unit/log/`

- [ ] **Step 2: typecheck**

Run: `npm run typecheck`

- [ ] **Step 3: Commit**

```bash
git add -A
git commit -m "feat(log): complete trace/span logging system with UI"
```
