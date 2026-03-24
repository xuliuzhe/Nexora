import { describe, it, expect, beforeEach } from 'vitest'
import Database from 'better-sqlite3'
import { createSkillProposalRepo } from '@main/database/repositories/skillProposalRepo'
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
  `).run(id, `skill-${id.slice(0, 8)}`, 'Display', 'Desc', 'v1 content')
  return id
}

describe('skillProposalRepo', () => {
  let db: Database.Database
  let repo: ReturnType<typeof createSkillProposalRepo>

  beforeEach(() => {
    db = makeDb()
    repo = createSkillProposalRepo(db)
  })

  // ── create + getById ──────────────────────────────────────────────────────

  describe('create', () => {
    it('inserts a proposal and returns it', () => {
      const skillId = insertSkill(db)
      const row = repo.create({
        skillId,
        proposedBy: 'agent-1',
        currentContent: 'old content',
        proposedContent: 'new content',
        changeSummary: 'Improved wording',
      })

      expect(row.id).toBeTruthy()
      expect(row.skill_id).toBe(skillId)
      expect(row.proposed_by).toBe('agent-1')
      expect(row.current_content).toBe('old content')
      expect(row.proposed_content).toBe('new content')
      expect(row.change_summary).toBe('Improved wording')
      expect(row.status).toBe('pending')
      expect(row.reviewed_by).toBeNull()
      expect(row.reviewed_at).toBeNull()
    })

    it('stores null change_summary when omitted', () => {
      const skillId = insertSkill(db)
      const row = repo.create({
        skillId,
        proposedBy: 'agent-2',
        currentContent: 'old',
        proposedContent: 'new',
      })
      expect(row.change_summary).toBeNull()
    })
  })

  describe('getById', () => {
    it('retrieves a proposal by id', () => {
      const skillId = insertSkill(db)
      const created = repo.create({ skillId, proposedBy: 'a', currentContent: 'c', proposedContent: 'n' })
      const fetched = repo.getById(created.id)
      expect(fetched).toBeDefined()
      expect(fetched!.id).toBe(created.id)
    })

    it('returns undefined for unknown id', () => {
      expect(repo.getById('ghost')).toBeUndefined()
    })
  })

  // ── listPending ───────────────────────────────────────────────────────────

  describe('listPending', () => {
    it('returns only pending proposals, ordered by created_at DESC', () => {
      const skillId = insertSkill(db)
      const p1 = repo.create({ skillId, proposedBy: 'a', currentContent: 'c', proposedContent: 'n1' })
      const p2 = repo.create({ skillId, proposedBy: 'b', currentContent: 'c', proposedContent: 'n2' })
      const p3 = repo.create({ skillId, proposedBy: 'c', currentContent: 'c', proposedContent: 'n3' })

      // approve p1
      repo.review(p1.id, 'approved', 'admin')

      const pending = repo.listPending()
      expect(pending).toHaveLength(2)
      const pendingIds = pending.map(p => p.id)
      expect(pendingIds).toContain(p2.id)
      expect(pendingIds).toContain(p3.id)
      expect(pendingIds).not.toContain(p1.id)
      pending.forEach(p => expect(p.status).toBe('pending'))
    })

    it('returns empty array when no pending proposals', () => {
      expect(repo.listPending()).toEqual([])
    })
  })

  // ── listBySkill ───────────────────────────────────────────────────────────

  describe('listBySkill', () => {
    it('returns all proposals for a skill regardless of status', () => {
      const skill1 = insertSkill(db)
      const skill2 = insertSkill(db)
      const p1 = repo.create({ skillId: skill1, proposedBy: 'a', currentContent: 'c', proposedContent: 'n' })
      const p2 = repo.create({ skillId: skill1, proposedBy: 'b', currentContent: 'c', proposedContent: 'm' })
      repo.create({ skillId: skill2, proposedBy: 'c', currentContent: 'x', proposedContent: 'y' })

      repo.review(p1.id, 'approved', 'admin')

      const result = repo.listBySkill(skill1)
      expect(result).toHaveLength(2)
      const ids = result.map(r => r.id)
      expect(ids).toContain(p1.id)
      expect(ids).toContain(p2.id)
    })

    it('returns empty array for unknown skill', () => {
      expect(repo.listBySkill('ghost')).toEqual([])
    })
  })

  // ── review (approve) ──────────────────────────────────────────────────────

  describe('review - approve', () => {
    it('sets status to approved and records reviewer', () => {
      const skillId = insertSkill(db)
      const p = repo.create({ skillId, proposedBy: 'agent', currentContent: 'c', proposedContent: 'n' })

      repo.review(p.id, 'approved', 'admin-user')

      const updated = repo.getById(p.id)!
      expect(updated.status).toBe('approved')
      expect(updated.reviewed_by).toBe('admin-user')
      expect(updated.reviewed_at).not.toBeNull()
    })
  })

  // ── review (reject) ───────────────────────────────────────────────────────

  describe('review - reject', () => {
    it('sets status to rejected and records reviewer', () => {
      const skillId = insertSkill(db)
      const p = repo.create({ skillId, proposedBy: 'agent', currentContent: 'c', proposedContent: 'n' })

      repo.review(p.id, 'rejected', 'reviewer-1')

      const updated = repo.getById(p.id)!
      expect(updated.status).toBe('rejected')
      expect(updated.reviewed_by).toBe('reviewer-1')
      expect(updated.reviewed_at).not.toBeNull()
    })
  })

  // ── countPending ─────────────────────────────────────────────────────────

  describe('countPending', () => {
    it('returns 0 when no pending proposals', () => {
      expect(repo.countPending()).toBe(0)
    })

    it('returns correct count of pending proposals', () => {
      const skillId = insertSkill(db)
      const p1 = repo.create({ skillId, proposedBy: 'a', currentContent: 'c', proposedContent: 'n1' })
      repo.create({ skillId, proposedBy: 'b', currentContent: 'c', proposedContent: 'n2' })
      repo.create({ skillId, proposedBy: 'c', currentContent: 'c', proposedContent: 'n3' })

      expect(repo.countPending()).toBe(3)

      repo.review(p1.id, 'approved', 'admin')

      expect(repo.countPending()).toBe(2)
    })
  })
})
