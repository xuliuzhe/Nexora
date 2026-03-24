import { describe, it, expect, beforeEach } from 'vitest'
import Database from 'better-sqlite3'
import { createSkillRepo } from '@main/database/repositories/skillRepo'

const SKILLS_DDL = `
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
  db.exec(SKILLS_DDL)
  return db
}

describe('skillRepo', () => {
  let db: Database.Database
  let repo: ReturnType<typeof createSkillRepo>

  beforeEach(() => {
    db = makeDb()
    repo = createSkillRepo(db)
  })

  // ── create + getById ──────────────────────────────────────────────────────

  describe('create + getById', () => {
    it('inserts a skill and retrieves it by id', () => {
      const row = repo.create({
        name: 'greet',
        displayName: 'Greeting',
        description: 'Says hello',
        content: 'Hello, world!',
        source: 'user',
      })

      expect(row.id).toBeTruthy()
      expect(row.name).toBe('greet')
      expect(row.display_name).toBe('Greeting')
      expect(row.description).toBe('Says hello')
      expect(row.content).toBe('Hello, world!')
      expect(row.source).toBe('user')
      expect(row.version).toBe(1)
      expect(row.is_active).toBe(1)
      expect(row.auto_approve).toBe(0)
      expect(row.workspace_id).toBeNull()

      const fetched = repo.getById(row.id)
      expect(fetched).toBeDefined()
      expect(fetched!.id).toBe(row.id)
    })

    it('returns undefined for unknown id', () => {
      expect(repo.getById('no-such-id')).toBeUndefined()
    })

    it('stores optional fields correctly', () => {
      const row = repo.create({
        name: 'search',
        displayName: 'Web Search',
        description: 'Search the web',
        content: 'Use search tool',
        source: 'system',
        filePath: '/tools/search.md',
        tags: '["web", "search"]',
        allowedTools: '["http_request"]',
        allowedAgents: '["ResearchAgent"]',
        workspaceId: 'ws-1',
        createdBy: 'user-1',
      })

      expect(row.file_path).toBe('/tools/search.md')
      expect(row.tags).toBe('["web", "search"]')
      expect(row.allowed_tools).toBe('["http_request"]')
      expect(row.allowed_agents).toBe('["ResearchAgent"]')
      expect(row.workspace_id).toBe('ws-1')
      expect(row.created_by).toBe('user-1')
    })
  })

  // ── listByWorkspace ───────────────────────────────────────────────────────

  describe('listByWorkspace', () => {
    it('returns only skills for the given workspace', () => {
      repo.create({ name: 'skill-a', displayName: 'A', description: 'd', content: 'c', source: 'user', workspaceId: 'ws-1' })
      repo.create({ name: 'skill-b', displayName: 'B', description: 'd', content: 'c', source: 'user', workspaceId: 'ws-1' })
      repo.create({ name: 'skill-c', displayName: 'C', description: 'd', content: 'c', source: 'user', workspaceId: 'ws-2' })

      const ws1 = repo.listByWorkspace('ws-1')
      expect(ws1).toHaveLength(2)
      expect(ws1.map(r => r.name).sort()).toEqual(['skill-a', 'skill-b'])

      const ws2 = repo.listByWorkspace('ws-2')
      expect(ws2).toHaveLength(1)
      expect(ws2[0].name).toBe('skill-c')
    })

    it('returns empty array for unknown workspace', () => {
      expect(repo.listByWorkspace('ws-unknown')).toEqual([])
    })
  })

  // ── listAll ───────────────────────────────────────────────────────────────

  describe('listAll', () => {
    it('returns all skills across workspaces', () => {
      repo.create({ name: 'x', displayName: 'X', description: 'd', content: 'c', source: 'user', workspaceId: 'ws-1' })
      repo.create({ name: 'y', displayName: 'Y', description: 'd', content: 'c', source: 'user', workspaceId: 'ws-2' })
      repo.create({ name: 'z', displayName: 'Z', description: 'd', content: 'c', source: 'system' })

      expect(repo.listAll()).toHaveLength(3)
    })
  })

  // ── listActive ────────────────────────────────────────────────────────────

  describe('listActive', () => {
    it('only returns active skills', () => {
      const active = repo.create({ name: 'act', displayName: 'A', description: 'd', content: 'c', source: 'user', workspaceId: 'ws-1' })
      const inactive = repo.create({ name: 'inact', displayName: 'I', description: 'd', content: 'c', source: 'user', workspaceId: 'ws-1' })
      repo.toggleActive(inactive.id, false)

      const result = repo.listActive('ws-1')
      expect(result).toHaveLength(1)
      expect(result[0].id).toBe(active.id)
    })
  })

  // ── getByNameAndWorkspace ─────────────────────────────────────────────────

  describe('getByNameAndWorkspace', () => {
    it('finds a workspace-scoped skill by name', () => {
      const row = repo.create({ name: 'greet', displayName: 'G', description: 'd', content: 'c', source: 'user', workspaceId: 'ws-1' })
      const found = repo.getByNameAndWorkspace('greet', 'ws-1')
      expect(found).toBeDefined()
      expect(found!.id).toBe(row.id)
    })

    it('does not return a different workspace skill', () => {
      repo.create({ name: 'greet', displayName: 'G', description: 'd', content: 'c', source: 'user', workspaceId: 'ws-2' })
      expect(repo.getByNameAndWorkspace('greet', 'ws-1')).toBeUndefined()
    })

    it('finds a global skill (NULL workspace) when no workspaceId given', () => {
      const row = repo.create({ name: 'global-skill', displayName: 'G', description: 'd', content: 'c', source: 'system' })
      const found = repo.getByNameAndWorkspace('global-skill')
      expect(found).toBeDefined()
      expect(found!.id).toBe(row.id)
    })

    it('does not mix global and workspace skills', () => {
      repo.create({ name: 'shared', displayName: 'S', description: 'd', content: 'c', source: 'system' })
      expect(repo.getByNameAndWorkspace('shared', 'ws-1')).toBeUndefined()
    })
  })

  // ── updateContent (version bumping) ──────────────────────────────────────

  describe('updateContent', () => {
    it('bumps version and saves old content to skill_versions', () => {
      const original = repo.create({ name: 'evolve', displayName: 'E', description: 'd', content: 'v1 content', source: 'user' })
      expect(original.version).toBe(1)

      repo.updateContent(original.id, 'v2 content', 'First revision')

      const updated = repo.getById(original.id)!
      expect(updated.version).toBe(2)
      expect(updated.content).toBe('v2 content')

      // Old content saved to skill_versions
      const versions = db.prepare('SELECT * FROM skill_versions WHERE skill_id = ? ORDER BY version').all(original.id) as Array<{version: number; content: string; change_note: string}>
      expect(versions).toHaveLength(1)
      expect(versions[0].version).toBe(1)
      expect(versions[0].content).toBe('v1 content')
      expect(versions[0].change_note).toBe('First revision')
    })

    it('bumps version multiple times creating version history', () => {
      const s = repo.create({ name: 'multi', displayName: 'M', description: 'd', content: 'v1', source: 'user' })
      repo.updateContent(s.id, 'v2', 'second')
      repo.updateContent(s.id, 'v3', 'third')

      const updated = repo.getById(s.id)!
      expect(updated.version).toBe(3)
      expect(updated.content).toBe('v3')

      const versions = db.prepare('SELECT * FROM skill_versions WHERE skill_id = ? ORDER BY version').all(s.id) as Array<{version: number}>
      expect(versions).toHaveLength(2)
      expect(versions[0].version).toBe(1)
      expect(versions[1].version).toBe(2)
    })

    it('updateContent without change_note stores NULL', () => {
      const s = repo.create({ name: 'no-note', displayName: 'N', description: 'd', content: 'original', source: 'user' })
      repo.updateContent(s.id, 'new content')
      const versions = db.prepare('SELECT * FROM skill_versions WHERE skill_id = ?').all(s.id) as Array<{change_note: string | null}>
      expect(versions[0].change_note).toBeNull()
    })
  })

  // ── update (metadata) ─────────────────────────────────────────────────────

  describe('update', () => {
    it('updates metadata fields', () => {
      const s = repo.create({ name: 'upd', displayName: 'Old', description: 'old desc', content: 'c', source: 'user' })
      repo.update(s.id, { displayName: 'New', description: 'new desc' })
      const updated = repo.getById(s.id)!
      expect(updated.display_name).toBe('New')
      expect(updated.description).toBe('new desc')
    })
  })

  // ── deleteById ────────────────────────────────────────────────────────────

  describe('deleteById', () => {
    it('removes the skill from the database', () => {
      const s = repo.create({ name: 'del', displayName: 'D', description: 'd', content: 'c', source: 'user' })
      repo.deleteById(s.id)
      expect(repo.getById(s.id)).toBeUndefined()
    })

    it('returns without error when id does not exist', () => {
      expect(() => repo.deleteById('ghost')).not.toThrow()
    })
  })

  // ── toggleActive ─────────────────────────────────────────────────────────

  describe('toggleActive', () => {
    it('sets is_active to 0', () => {
      const s = repo.create({ name: 'tog', displayName: 'T', description: 'd', content: 'c', source: 'user' })
      repo.toggleActive(s.id, false)
      expect(repo.getById(s.id)!.is_active).toBe(0)
    })

    it('sets is_active back to 1', () => {
      const s = repo.create({ name: 'tog2', displayName: 'T2', description: 'd', content: 'c', source: 'user' })
      repo.toggleActive(s.id, false)
      repo.toggleActive(s.id, true)
      expect(repo.getById(s.id)!.is_active).toBe(1)
    })
  })
})
