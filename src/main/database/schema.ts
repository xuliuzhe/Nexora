export const SCHEMA_VERSION = 7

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

-- 工作区表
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

-- 用户渠道绑定表（一个用户可绑定多个渠道）
CREATE TABLE IF NOT EXISTS user_channels (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  channel_name TEXT NOT NULL,
  channel_user_id TEXT NOT NULL,
  default_workspace_id TEXT,
  metadata TEXT DEFAULT '{}',
  created_at TEXT DEFAULT (datetime('now')),
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  FOREIGN KEY (default_workspace_id) REFERENCES workspaces(id) ON DELETE SET NULL,
  UNIQUE(channel_name, channel_user_id)
);
CREATE INDEX IF NOT EXISTS idx_uc_lookup ON user_channels(channel_name, channel_user_id);

-- 对话表
CREATE TABLE IF NOT EXISTS conversations (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  workspace_id TEXT,
  title TEXT DEFAULT '',
  status TEXT DEFAULT 'active' CHECK(status IN ('active', 'archived', 'deleted')),
  created_at TEXT DEFAULT (datetime('now')),
  updated_at TEXT DEFAULT (datetime('now')),
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  FOREIGN KEY (workspace_id) REFERENCES workspaces(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_conv_user ON conversations(user_id, updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_conv_ws ON conversations(workspace_id);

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
  workspace_id TEXT,
  category TEXT NOT NULL CHECK(category IN ('summary', 'preference', 'knowledge', 'experience')),
  content TEXT NOT NULL,
  keywords TEXT DEFAULT '',
  source_conversation_id TEXT,
  importance INTEGER DEFAULT 5,
  access_count INTEGER DEFAULT 0,
  confidence REAL DEFAULT 1.0,
  source TEXT DEFAULT 'manual',
  expires_at DATETIME,
  created_at TEXT DEFAULT (datetime('now')),
  updated_at TEXT DEFAULT (datetime('now')),
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  FOREIGN KEY (workspace_id) REFERENCES workspaces(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_mem_user ON memories(user_id, category);
CREATE INDEX IF NOT EXISTS idx_mem_ws ON memories(workspace_id);

-- 记忆 FTS5 全文索引
CREATE VIRTUAL TABLE IF NOT EXISTS memories_fts USING fts5(
  content,
  keywords,
  content_rowid='rowid',
  tokenize='unicode61'
);

-- FTS5 同步触发器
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
  user_id TEXT,
  workspace_id TEXT,
  name TEXT NOT NULL,
  description TEXT DEFAULT '',
  system_prompt TEXT NOT NULL,
  capabilities TEXT DEFAULT '[]',
  llm_model TEXT DEFAULT 'default',
  is_active INTEGER DEFAULT 1,
  is_template INTEGER DEFAULT 0,
  created_at TEXT DEFAULT (datetime('now')),
  updated_at TEXT DEFAULT (datetime('now')),
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  FOREIGN KEY (workspace_id) REFERENCES workspaces(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_agent_user ON agent_configs(user_id, is_active);
CREATE INDEX IF NOT EXISTS idx_agent_ws ON agent_configs(workspace_id);

-- 任务日志表（含 token 用量）
CREATE TABLE IF NOT EXISTS task_logs (
  id TEXT PRIMARY KEY,
  conversation_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  workspace_id TEXT,
  agent_name TEXT NOT NULL,
  task_type TEXT NOT NULL,
  input_summary TEXT,
  output_summary TEXT,
  status TEXT DEFAULT 'pending' CHECK(status IN ('pending', 'running', 'completed', 'failed', 'cancelled')),
  duration_ms INTEGER,
  prompt_tokens INTEGER DEFAULT 0,
  completion_tokens INTEGER DEFAULT 0,
  llm_model TEXT,
  parent_task_id TEXT,
  agent_layer TEXT,
  plan_step_id TEXT,
  created_at TEXT DEFAULT (datetime('now')),
  completed_at TEXT,
  FOREIGN KEY (conversation_id) REFERENCES conversations(id) ON DELETE CASCADE,
  FOREIGN KEY (workspace_id) REFERENCES workspaces(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_task_conv ON task_logs(conversation_id, created_at);
CREATE INDEX IF NOT EXISTS idx_task_user ON task_logs(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_task_status ON task_logs(status);
CREATE INDEX IF NOT EXISTS idx_task_ws ON task_logs(workspace_id);

-- 聊天室表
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

-- 聊天消息表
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

-- Schema 版本
CREATE TABLE IF NOT EXISTS schema_version (
  version INTEGER PRIMARY KEY
);

-- Agent 记忆表（多级 Agent 系统）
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

-- 技能配置表
CREATE TABLE IF NOT EXISTS skill_configs (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  name         TEXT NOT NULL,
  enabled      INTEGER DEFAULT 1,
  workspace_id TEXT,
  config_json  TEXT,
  updated_at   DATETIME DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(name, workspace_id)
);

-- 技能表（Skill System v5）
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

-- 技能历史版本表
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

-- 技能更新提案表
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

-- Agent 与技能关联表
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

-- Traces 表（一次完整的 Agent 执行记录）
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

-- Spans 表（Trace 内的单个执行步骤）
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

-- Agent 表（Agent System v7）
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
`
