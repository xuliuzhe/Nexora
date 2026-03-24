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
