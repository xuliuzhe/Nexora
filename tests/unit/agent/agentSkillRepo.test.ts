import { describe, it, expect, beforeEach } from 'vitest'
import Database from 'better-sqlite3'
import { createAgentSkillRepo } from '@main/database/repositories/agentSkillRepo'

// agent_skills has FK to agent_configs(id) and skills(id) per schema.ts
const SETUP_DDL = `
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
  updated_at TEXT DEFAULT (datetime('now'))
);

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

CREATE TABLE IF NOT EXISTS agent_skills (
  agent_id TEXT NOT NULL,
  skill_id TEXT NOT NULL,
  priority INTEGER DEFAULT 0,
  PRIMARY KEY (agent_id, skill_id),
  FOREIGN KEY (agent_id) REFERENCES agent_configs(id) ON DELETE CASCADE,
  FOREIGN KEY (skill_id) REFERENCES skills(id) ON DELETE CASCADE
);
`

function makeDb() {
  const db = new Database(':memory:')
  db.pragma('foreign_keys = ON')
  db.exec(SETUP_DDL)
  return db
}

function insertAgent(db: Database.Database, id: string, name: string = 'Test Agent') {
  db.prepare(`
    INSERT INTO agent_configs (id, name, system_prompt) VALUES (?, ?, 'sp')
  `).run(id, name)
}

function insertSkill(db: Database.Database, id: string, name: string = 'test-skill') {
  db.prepare(`
    INSERT INTO skills (id, name, display_name, description, content) VALUES (?, ?, 'Skill', 'desc', 'content')
  `).run(id, name)
}

describe('agentSkillRepo', () => {
  let db: Database.Database
  let repo: ReturnType<typeof createAgentSkillRepo>

  beforeEach(() => {
    db = makeDb()
    repo = createAgentSkillRepo(db)
  })

  // ── bind + listByAgent ────────────────────────────────────────────────────

  describe('bind + listByAgent', () => {
    it('binds a skill to an agent and lists it', () => {
      insertAgent(db, 'agent-1')
      insertSkill(db, 'skill-1')

      repo.bind('agent-1', 'skill-1')

      const bindings = repo.listByAgent('agent-1')
      expect(bindings).toHaveLength(1)
      expect(bindings[0].agent_id).toBe('agent-1')
      expect(bindings[0].skill_id).toBe('skill-1')
      expect(bindings[0].priority).toBe(0)
    })

    it('stores priority value', () => {
      insertAgent(db, 'agent-1')
      insertSkill(db, 'skill-1')
      insertSkill(db, 'skill-2', 'skill-two')

      repo.bind('agent-1', 'skill-1', 10)
      repo.bind('agent-1', 'skill-2', 5)

      const bindings = repo.listByAgent('agent-1')
      expect(bindings).toHaveLength(2)
      // ordered by priority ascending: 5 then 10
      expect(bindings[0].skill_id).toBe('skill-2')
      expect(bindings[0].priority).toBe(5)
      expect(bindings[1].skill_id).toBe('skill-1')
      expect(bindings[1].priority).toBe(10)
    })

    it('replaces existing binding (INSERT OR REPLACE) with new priority', () => {
      insertAgent(db, 'agent-1')
      insertSkill(db, 'skill-1')

      repo.bind('agent-1', 'skill-1', 0)
      repo.bind('agent-1', 'skill-1', 99)

      const bindings = repo.listByAgent('agent-1')
      expect(bindings).toHaveLength(1)
      expect(bindings[0].priority).toBe(99)
    })

    it('returns empty array for agent with no bindings', () => {
      insertAgent(db, 'agent-1')
      expect(repo.listByAgent('agent-1')).toEqual([])
    })

    it('returns empty array for unknown agent id', () => {
      expect(repo.listByAgent('ghost-agent')).toEqual([])
    })
  })

  // ── listBySkill ───────────────────────────────────────────────────────────

  describe('listBySkill', () => {
    it('returns all agents bound to a skill', () => {
      insertAgent(db, 'agent-1', 'Agent One')
      insertAgent(db, 'agent-2', 'Agent Two')
      insertSkill(db, 'skill-1')

      repo.bind('agent-1', 'skill-1')
      repo.bind('agent-2', 'skill-1')

      const bindings = repo.listBySkill('skill-1')
      expect(bindings).toHaveLength(2)
      expect(bindings.map(b => b.agent_id).sort()).toEqual(['agent-1', 'agent-2'])
    })

    it('returns empty array when skill has no bindings', () => {
      insertSkill(db, 'skill-1')
      expect(repo.listBySkill('skill-1')).toEqual([])
    })

    it('returns empty array for unknown skill id', () => {
      expect(repo.listBySkill('ghost-skill')).toEqual([])
    })
  })

  // ── unbind ────────────────────────────────────────────────────────────────

  describe('unbind', () => {
    it('removes the binding between an agent and a skill', () => {
      insertAgent(db, 'agent-1')
      insertSkill(db, 'skill-1')
      insertSkill(db, 'skill-2', 'skill-two')

      repo.bind('agent-1', 'skill-1')
      repo.bind('agent-1', 'skill-2')

      repo.unbind('agent-1', 'skill-1')

      const bindings = repo.listByAgent('agent-1')
      expect(bindings).toHaveLength(1)
      expect(bindings[0].skill_id).toBe('skill-2')
    })

    it('does not throw when binding does not exist', () => {
      insertAgent(db, 'agent-1')
      insertSkill(db, 'skill-1')
      expect(() => repo.unbind('agent-1', 'skill-1')).not.toThrow()
    })

    it('does not affect other agents bindings to the same skill', () => {
      insertAgent(db, 'agent-1', 'Agent One')
      insertAgent(db, 'agent-2', 'Agent Two')
      insertSkill(db, 'skill-1')

      repo.bind('agent-1', 'skill-1')
      repo.bind('agent-2', 'skill-1')

      repo.unbind('agent-1', 'skill-1')

      const bySkill = repo.listBySkill('skill-1')
      expect(bySkill).toHaveLength(1)
      expect(bySkill[0].agent_id).toBe('agent-2')
    })
  })
})
