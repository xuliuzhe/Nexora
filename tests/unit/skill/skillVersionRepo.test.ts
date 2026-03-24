import { describe, it, expect, beforeEach } from 'vitest'
import Database from 'better-sqlite3'
import { createSkillVersionRepo } from '@main/database/repositories/skillVersionRepo'
import { randomUUID } from 'crypto'

const DDL = `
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
`

function makeDb() {
  const db = new Database(':memory:')
  db.exec(DDL)
  return db
}

function insertSkill(db: Database.Database, id = randomUUID()): string {
  db.prepare(`
    INSERT INTO skills (id, name, display_name, description, content)
    VALUES (?, ?, ?, ?, ?)
  `).run(id, `skill-${id.slice(0, 8)}`, 'Display', 'Desc', 'Content v1')
  return id
}

describe('skillVersionRepo', () => {
  let db: Database.Database
  let repo: ReturnType<typeof createSkillVersionRepo>

  beforeEach(() => {
    db = makeDb()
    repo = createSkillVersionRepo(db)
  })

  // ── create ────────────────────────────────────────────────────────────────

  describe('create', () => {
    it('inserts a version row and returns it', () => {
      const skillId = insertSkill(db)
      const row = repo.create(skillId, 1, 'v1 content', 'Initial', 'user-1')

      expect(row.id).toBeTruthy()
      expect(row.skill_id).toBe(skillId)
      expect(row.version).toBe(1)
      expect(row.content).toBe('v1 content')
      expect(row.change_note).toBe('Initial')
      expect(row.created_by).toBe('user-1')
    })

    it('inserts without optional fields', () => {
      const skillId = insertSkill(db)
      const row = repo.create(skillId, 1, 'content')

      expect(row.change_note).toBeNull()
      expect(row.created_by).toBeNull()
    })
  })

  // ── listBySkill ───────────────────────────────────────────────────────────

  describe('listBySkill', () => {
    it('returns versions ordered by version DESC', () => {
      const skillId = insertSkill(db)
      repo.create(skillId, 1, 'v1')
      repo.create(skillId, 2, 'v2')
      repo.create(skillId, 3, 'v3')

      const versions = repo.listBySkill(skillId)
      expect(versions).toHaveLength(3)
      expect(versions[0].version).toBe(3)
      expect(versions[1].version).toBe(2)
      expect(versions[2].version).toBe(1)
    })

    it('returns empty array for unknown skill', () => {
      expect(repo.listBySkill('no-such-skill')).toEqual([])
    })

    it('returns only versions for the specified skill', () => {
      const skill1 = insertSkill(db)
      const skill2 = insertSkill(db)
      repo.create(skill1, 1, 'skill1-v1')
      repo.create(skill2, 1, 'skill2-v1')

      const result = repo.listBySkill(skill1)
      expect(result).toHaveLength(1)
      expect(result[0].skill_id).toBe(skill1)
    })
  })

  // ── getVersion ────────────────────────────────────────────────────────────

  describe('getVersion', () => {
    it('returns the specific version row', () => {
      const skillId = insertSkill(db)
      repo.create(skillId, 1, 'v1 content', 'first')
      repo.create(skillId, 2, 'v2 content', 'second')

      const v1 = repo.getVersion(skillId, 1)
      expect(v1).toBeDefined()
      expect(v1!.content).toBe('v1 content')
      expect(v1!.change_note).toBe('first')

      const v2 = repo.getVersion(skillId, 2)
      expect(v2).toBeDefined()
      expect(v2!.content).toBe('v2 content')
    })

    it('returns undefined for non-existent version', () => {
      const skillId = insertSkill(db)
      repo.create(skillId, 1, 'v1')
      expect(repo.getVersion(skillId, 99)).toBeUndefined()
    })

    it('returns undefined for unknown skill', () => {
      expect(repo.getVersion('ghost', 1)).toBeUndefined()
    })
  })
})
