import type Database from 'better-sqlite3'
import { randomUUID } from 'crypto'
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

    if (currentVersion < 2) {
      migrateV1ToV2(db)
    }
    if (currentVersion < 3) {
      migrateV2ToV3(db)
    }
    if (currentVersion < 4) {
      migrateV3ToV4(db)
    }
    if (currentVersion < 5) {
      migrateV4ToV5(db)
    }
    if (currentVersion < 6) {
      migrateV5ToV6(db)
    }
  }
}

function migrateV1ToV2(db: Database.Database): void {
  log.info('Running migration v1 → v2: Adding workspaces')

  const migrate = db.transaction(() => {
    // 1. Create workspaces table
    db.exec(`
      CREATE TABLE IF NOT EXISTS workspaces (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        name TEXT NOT NULL,
        description TEXT DEFAULT '',
        is_default INTEGER DEFAULT 0,
        created_at TEXT DEFAULT (datetime('now')),
        updated_at TEXT DEFAULT (datetime('now')),
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
      );
      CREATE INDEX IF NOT EXISTS idx_ws_user ON workspaces(user_id);
      CREATE UNIQUE INDEX IF NOT EXISTS idx_ws_default ON workspaces(user_id, is_default) WHERE is_default = 1;
    `)

    // 2. Create a default workspace for each existing user
    const users = db.prepare('SELECT id FROM users').all() as { id: string }[]
    const insertWs = db.prepare(
      'INSERT INTO workspaces (id, user_id, name, is_default) VALUES (?, ?, ?, 1)'
    )
    const userWsMap = new Map<string, string>()
    for (const user of users) {
      const wsId = randomUUID()
      insertWs.run(wsId, user.id, '默认空间')
      userWsMap.set(user.id, wsId)
    }

    // 3. Add workspace_id columns to existing tables
    db.exec(`ALTER TABLE conversations ADD COLUMN workspace_id TEXT REFERENCES workspaces(id) ON DELETE CASCADE`)
    db.exec(`ALTER TABLE memories ADD COLUMN workspace_id TEXT REFERENCES workspaces(id) ON DELETE CASCADE`)
    db.exec(`ALTER TABLE agent_configs ADD COLUMN workspace_id TEXT REFERENCES workspaces(id) ON DELETE CASCADE`)
    db.exec(`ALTER TABLE task_logs ADD COLUMN workspace_id TEXT REFERENCES workspaces(id) ON DELETE CASCADE`)

    // 4. Backfill workspace_id for existing data
    const updateConv = db.prepare('UPDATE conversations SET workspace_id = ? WHERE user_id = ? AND workspace_id IS NULL')
    const updateMem = db.prepare('UPDATE memories SET workspace_id = ? WHERE user_id = ? AND workspace_id IS NULL')
    const updateAgent = db.prepare('UPDATE agent_configs SET workspace_id = ? WHERE user_id = ? AND workspace_id IS NULL')
    const updateTask = db.prepare('UPDATE task_logs SET workspace_id = ? WHERE user_id = ? AND workspace_id IS NULL')

    for (const [userId, wsId] of userWsMap) {
      updateConv.run(wsId, userId)
      updateMem.run(wsId, userId)
      updateAgent.run(wsId, userId)
      updateTask.run(wsId, userId)
    }

    // 5. Create workspace indexes on existing tables
    db.exec(`CREATE INDEX IF NOT EXISTS idx_conv_ws ON conversations(workspace_id)`)
    db.exec(`CREATE INDEX IF NOT EXISTS idx_mem_ws ON memories(workspace_id)`)
    db.exec(`CREATE INDEX IF NOT EXISTS idx_agent_ws ON agent_configs(workspace_id)`)
    db.exec(`CREATE INDEX IF NOT EXISTS idx_task_ws ON task_logs(workspace_id)`)

    // 6. Add default_workspace_id to user_channels
    db.exec(`ALTER TABLE user_channels ADD COLUMN default_workspace_id TEXT REFERENCES workspaces(id) ON DELETE SET NULL`)

    // 7. Update schema version
    db.prepare('UPDATE schema_version SET version = 2').run()
  })

  migrate()
  log.info('Migration v1 → v2 completed')
}

function migrateV2ToV3(db: Database.Database): void {
  log.info('Running migration v2 → v3: Adding chat rooms')

  const migrate = db.transaction(() => {
    db.exec(`
      CREATE TABLE IF NOT EXISTS chat_rooms (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        workspace_id TEXT NOT NULL,
        title TEXT DEFAULT 'New Chat',
        created_at INTEGER NOT NULL DEFAULT (unixepoch()),
        updated_at INTEGER NOT NULL DEFAULT (unixepoch()),
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
        FOREIGN KEY (workspace_id) REFERENCES workspaces(id) ON DELETE CASCADE
      );
      CREATE INDEX IF NOT EXISTS idx_chat_rooms_user ON chat_rooms(user_id, workspace_id);

      CREATE TABLE IF NOT EXISTS chat_messages (
        id TEXT PRIMARY KEY,
        room_id TEXT NOT NULL,
        role TEXT NOT NULL CHECK(role IN ('user', 'agent', 'system')),
        agent_name TEXT,
        content_type TEXT NOT NULL CHECK(content_type IN ('text', 'tool_call', 'tool_result', 'status')),
        content TEXT NOT NULL,
        parent_id TEXT,
        seq INTEGER NOT NULL DEFAULT 0,
        created_at INTEGER NOT NULL DEFAULT (unixepoch()),
        FOREIGN KEY (room_id) REFERENCES chat_rooms(id) ON DELETE CASCADE
      );
      CREATE INDEX IF NOT EXISTS idx_chat_messages_room ON chat_messages(room_id, created_at);
    `)

    db.prepare('UPDATE schema_version SET version = 3').run()
  })

  migrate()
  log.info('Migration v2 → v3 completed')
}

function migrateV3ToV4(db: Database.Database): void {
  log.info('Running migration v3 → v4: Adding multi-level agent system tables')

  const migrate = db.transaction(() => {
    // 1. Add new columns to memories table
    db.exec(`ALTER TABLE memories ADD COLUMN confidence REAL DEFAULT 1.0`)
    db.exec(`ALTER TABLE memories ADD COLUMN source TEXT DEFAULT 'manual'`)
    db.exec(`ALTER TABLE memories ADD COLUMN expires_at DATETIME`)

    // 2. Create agent_memories table
    db.exec(`
      CREATE TABLE IF NOT EXISTS agent_memories (
        id           INTEGER PRIMARY KEY AUTOINCREMENT,
        agent_name   TEXT NOT NULL,
        workspace_id TEXT NOT NULL,
        content      TEXT NOT NULL,
        category     TEXT,
        confidence   REAL DEFAULT 0.8,
        created_at   DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at   DATETIME DEFAULT CURRENT_TIMESTAMP
      );
    `)

    // 3. Create skill_configs table
    db.exec(`
      CREATE TABLE IF NOT EXISTS skill_configs (
        id           INTEGER PRIMARY KEY AUTOINCREMENT,
        name         TEXT NOT NULL,
        enabled      INTEGER DEFAULT 1,
        workspace_id TEXT,
        config_json  TEXT,
        updated_at   DATETIME DEFAULT CURRENT_TIMESTAMP,
        UNIQUE(name, workspace_id)
      );
    `)

    // 4. Add new columns to task_logs table
    db.exec(`ALTER TABLE task_logs ADD COLUMN parent_task_id TEXT`)
    db.exec(`ALTER TABLE task_logs ADD COLUMN agent_layer TEXT`)
    db.exec(`ALTER TABLE task_logs ADD COLUMN plan_step_id TEXT`)

    // 5. Update schema version
    db.prepare('UPDATE schema_version SET version = 4').run()
  })

  migrate()
  log.info('Migration v3 → v4 completed')
}

function migrateV4ToV5(db: Database.Database): void {
  log.info('Running migration v4 → v5: Adding Skill System tables')

  const migrate = db.transaction(() => {
    // 1. 创建技能表
    db.exec(`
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
    `)

    // 2. 创建技能历史版本表
    db.exec(`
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
    `)

    // 3. 创建技能更新提案表
    db.exec(`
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
    `)

    // 4. 创建 Agent 与技能关联表
    db.exec(`
      CREATE TABLE IF NOT EXISTS agent_skills (
        agent_id TEXT NOT NULL,
        skill_id TEXT NOT NULL,
        priority INTEGER DEFAULT 0,
        PRIMARY KEY (agent_id, skill_id),
        FOREIGN KEY (agent_id) REFERENCES agent_configs(id) ON DELETE CASCADE,
        FOREIGN KEY (skill_id) REFERENCES skills(id) ON DELETE CASCADE
      );
    `)

    // 5. 创建索引
    db.exec(`CREATE INDEX IF NOT EXISTS idx_skill_ws ON skills(workspace_id);`)
    db.exec(`CREATE INDEX IF NOT EXISTS idx_skill_source ON skills(source);`)
    db.exec(`CREATE INDEX IF NOT EXISTS idx_sv_skill ON skill_versions(skill_id, version);`)
    db.exec(`CREATE INDEX IF NOT EXISTS idx_sup_skill ON skill_update_proposals(skill_id, status);`)

    // 6. 从旧 skill_configs 表迁移数据到新 skills 表（content 暂置空，由 SkillLoader 启动时填充）
    const oldSkills = db.prepare('SELECT * FROM skill_configs').all() as Array<{
      id: number
      name: string
      enabled: number
      workspace_id: string | null
      config_json: string | null
      updated_at: string
    }>

    const insertSkill = db.prepare(`
      INSERT INTO skills (id, name, display_name, description, content, is_active, workspace_id)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `)

    for (const row of oldSkills) {
      insertSkill.run(
        randomUUID(),
        row.name,
        row.name,
        '',
        '',
        row.enabled,
        row.workspace_id
      )
    }

    // 7. 将旧表重命名为 legacy 表，保留数据备查
    db.exec(`ALTER TABLE skill_configs RENAME TO _legacy_skill_configs`)

    // 8. 更新 schema 版本
    db.prepare('UPDATE schema_version SET version = 5').run()
  })

  migrate()
  log.info('Migration v4 → v5 completed')
}

function migrateV5ToV6(db: Database.Database): void {
  log.info('Running migration v5 → v6: Adding traces/spans tables')

  const migrate = db.transaction(() => {
    // 1. 创建 traces 表
    db.exec(`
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
    `)

    // 2. 创建 spans 表
    db.exec(`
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
    `)

    // 3. 创建索引
    db.exec(`CREATE INDEX IF NOT EXISTS idx_span_trace ON spans(trace_id, seq);`)
    db.exec(`CREATE INDEX IF NOT EXISTS idx_span_agent ON spans(agent_name, created_at DESC);`)
    db.exec(`CREATE INDEX IF NOT EXISTS idx_trace_room ON traces(room_id, created_at DESC);`)
    db.exec(`CREATE INDEX IF NOT EXISTS idx_trace_user ON traces(user_id, created_at DESC);`)
    db.exec(`CREATE INDEX IF NOT EXISTS idx_trace_workspace ON traces(workspace_id, created_at DESC);`)

    // 4. 从 task_logs 迁移数据：每行生成一个 trace + 一个 agent_run span
    const taskLogs = db.prepare('SELECT * FROM task_logs').all() as Array<{
      id: string
      conversation_id: string
      user_id: string
      workspace_id: string | null
      agent_name: string
      task_type: string
      input_summary: string | null
      output_summary: string | null
      status: string
      duration_ms: number | null
      prompt_tokens: number
      completion_tokens: number
      llm_model: string | null
      parent_task_id: string | null
      agent_layer: string | null
      plan_step_id: string | null
      created_at: string
      completed_at: string | null
    }>

    const insertTrace = db.prepare(`
      INSERT INTO traces (id, conversation_id, agent_name, user_id, workspace_id,
        input_text, output_text, status, total_duration_ms,
        total_prompt_tokens, total_completion_tokens, created_at, completed_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `)

    const insertSpan = db.prepare(`
      INSERT INTO spans (id, trace_id, parent_span_id, seq, agent_name, span_type,
        name, input, output, status, duration_ms,
        prompt_tokens, completion_tokens, metadata, created_at, completed_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `)

    for (const row of taskLogs) {
      const traceId = randomUUID()
      const spanId = row.id

      const createdAtTs = Math.floor(new Date(row.created_at).getTime() / 1000)
      const completedAtTs = row.completed_at
        ? Math.floor(new Date(row.completed_at).getTime() / 1000)
        : null

      // 插入 trace
      insertTrace.run(
        traceId,
        row.conversation_id,
        row.agent_name,
        row.user_id,
        row.workspace_id,
        row.input_summary,
        row.output_summary,
        row.status,
        row.duration_ms,
        row.prompt_tokens,
        row.completion_tokens,
        createdAtTs,
        completedAtTs
      )

      // 组装 metadata
      const metadata = JSON.stringify({
        task_type: row.task_type,
        llm_model: row.llm_model,
        plan_step_id: row.plan_step_id,
        agent_layer: row.agent_layer
      })

      // 插入 agent_run span
      insertSpan.run(
        spanId,
        traceId,
        row.parent_task_id,   // parent_span_id
        0,                    // seq
        row.agent_name,
        'agent_run',
        row.task_type,
        row.input_summary,
        row.output_summary,
        row.status,
        row.duration_ms,
        row.prompt_tokens,
        row.completion_tokens,
        metadata,
        createdAtTs,
        completedAtTs
      )
    }

    // 5. 将旧 task_logs 表重命名为 legacy 表，保留数据备查
    db.exec(`ALTER TABLE task_logs RENAME TO _legacy_task_logs`)

    // 6. 更新 schema 版本
    db.prepare('UPDATE schema_version SET version = 6').run()
  })

  migrate()
  log.info('Migration v5 → v6 completed')
}
