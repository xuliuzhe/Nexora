import { describe, it, expect, beforeEach, vi } from 'vitest'
import Database from 'better-sqlite3'
import { createSkillRepo } from '@main/database/repositories/skillRepo'
import { createSkillProposalRepo } from '@main/database/repositories/skillProposalRepo'
import { ProposeSkillUpdateTool } from '@main/tool/builtin/ProposeSkillUpdateTool'
import type { ToolContext } from '@main/tool/types'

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
  FOREIGN KEY (skill_id) REFERENCES skills(id) ON DELETE CASCADE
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

const MOCK_CONTEXT: ToolContext = {
  workingDir: '/tmp',
}

function makeDb() {
  const db = new Database(':memory:')
  db.exec(DDL)
  return db
}

describe('ProposeSkillUpdateTool', () => {
  let db: Database.Database
  let skillRepo: ReturnType<typeof createSkillRepo>
  let proposalRepo: ReturnType<typeof createSkillProposalRepo>
  let tool: ProposeSkillUpdateTool

  beforeEach(() => {
    db = makeDb()
    skillRepo = createSkillRepo(db)
    proposalRepo = createSkillProposalRepo(db)
    tool = new ProposeSkillUpdateTool(skillRepo, proposalRepo)
  })

  // ── Tool definition ───────────────────────────────────────────────────────

  it('has correct tool definition name', () => {
    expect(tool.definition.function.name).toBe('propose_skill_update')
  })

  it('defines required parameters', () => {
    const params = tool.definition.function.parameters as Record<string, unknown>
    expect(params.required).toContain('skill_name')
    expect(params.required).toContain('proposed_content')
    expect(params.required).toContain('change_summary')
  })

  // ── Skill not found ───────────────────────────────────────────────────────

  it('returns failure when skill not found', async () => {
    const result = await tool.execute(
      { skill_name: 'nonexistent', proposed_content: 'new', change_summary: 'fix' },
      MOCK_CONTEXT,
    )
    expect(result.success).toBe(false)
    expect(result.output).toContain('nonexistent')
  })

  // ── Pending proposal when auto_approve = 0 ────────────────────────────────

  it('creates a pending proposal when auto_approve is 0', async () => {
    skillRepo.create({
      name: 'test-skill',
      displayName: 'Test Skill',
      description: 'A test skill',
      content: 'original content',
      source: 'user',
    })
    // auto_approve defaults to 0

    const result = await tool.execute(
      {
        skill_name: 'test-skill',
        proposed_content: 'improved content',
        change_summary: 'Better explanation',
        agent_name: 'CodingAgent',
      },
      MOCK_CONTEXT,
    )

    expect(result.success).toBe(true)
    expect(result.output).toContain('待审核')

    const pending = proposalRepo.listPending()
    expect(pending).toHaveLength(1)
    expect(pending[0].proposed_content).toBe('improved content')
    expect(pending[0].proposed_by).toBe('CodingAgent')
    expect(pending[0].status).toBe('pending')
  })

  // ── Auto-apply when auto_approve = 1 ─────────────────────────────────────

  it('auto-applies content when auto_approve is 1', async () => {
    const skill = skillRepo.create({
      name: 'auto-skill',
      displayName: 'Auto Skill',
      description: 'Auto approve skill',
      content: 'original content',
      source: 'user',
    })
    // Set auto_approve = 1
    skillRepo.update(skill.id, { autoApprove: 1 })

    const result = await tool.execute(
      {
        skill_name: 'auto-skill',
        proposed_content: 'auto-updated content',
        change_summary: 'Auto update',
        agent_name: 'ResearchAgent',
      },
      MOCK_CONTEXT,
    )

    expect(result.success).toBe(true)
    expect(result.output).toContain('已自动更新')

    // Content should be updated directly, no pending proposal
    const updated = skillRepo.getByNameAndWorkspace('auto-skill')
    expect(updated!.content).toBe('auto-updated content')
    expect(updated!.version).toBe(2)

    const pending = proposalRepo.listPending()
    expect(pending).toHaveLength(0)
  })
})
