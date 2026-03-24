import { describe, it, expect, beforeEach } from 'vitest'
import Database from 'better-sqlite3'
import { createAgentRepo } from '@main/database/repositories/agentRepo'

const AGENTS_DDL = `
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
  updated_at INTEGER DEFAULT (unixepoch())
);
`

function makeDb() {
  const db = new Database(':memory:')
  db.exec(AGENTS_DDL)
  return db
}

describe('agentRepo', () => {
  let db: Database.Database
  let repo: ReturnType<typeof createAgentRepo>

  beforeEach(() => {
    db = makeDb()
    repo = createAgentRepo(db)
  })

  // ── create + getById ──────────────────────────────────────────────────────

  describe('create + getById', () => {
    it('inserts an agent and retrieves it by id', () => {
      const row = repo.create({
        name: 'coding-agent',
        displayName: 'Coding Agent',
        systemPrompt: 'You are a coding assistant.',
      })

      expect(row.id).toBeTruthy()
      expect(row.name).toBe('coding-agent')
      expect(row.display_name).toBe('Coding Agent')
      expect(row.system_prompt).toBe('You are a coding assistant.')
      expect(row.role).toBe('executor')
      expect(row.execution).toBe('main')
      expect(row.max_tool_rounds).toBe(20)
      expect(row.timeout_ms).toBe(300000)
      expect(row.is_active).toBe(1)
      expect(row.is_template).toBe(0)
      expect(row.avatar).toBeNull()
      expect(row.description).toBeNull()
      expect(row.workspace_id).toBeNull()
      expect(row.created_by).toBeNull()

      const fetched = repo.getById(row.id)
      expect(fetched).toBeDefined()
      expect(fetched!.id).toBe(row.id)
    })

    it('returns undefined for unknown id', () => {
      expect(repo.getById('no-such-id')).toBeUndefined()
    })

    it('stores optional fields correctly', () => {
      const row = repo.create({
        name: 'research-agent',
        displayName: 'Research Agent',
        systemPrompt: 'You are a research assistant.',
        avatar: 'https://example.com/avatar.png',
        description: 'Handles research tasks',
        role: 'coordinator',
        llmProvider: 'anthropic',
        llmModel: 'claude-3-5-sonnet-20241022',
        llmBaseUrl: 'https://api.anthropic.com',
        allowedTools: '["http_request"]',
        execution: 'worker',
        maxToolRounds: 10,
        timeoutMs: 60000,
        isTemplate: 1,
        isActive: 0,
        createdBy: 'user-1',
        workspaceId: 'ws-1',
      })

      expect(row.avatar).toBe('https://example.com/avatar.png')
      expect(row.description).toBe('Handles research tasks')
      expect(row.role).toBe('coordinator')
      expect(row.llm_provider).toBe('anthropic')
      expect(row.llm_model).toBe('claude-3-5-sonnet-20241022')
      expect(row.llm_base_url).toBe('https://api.anthropic.com')
      expect(row.allowed_tools).toBe('["http_request"]')
      expect(row.execution).toBe('worker')
      expect(row.max_tool_rounds).toBe(10)
      expect(row.timeout_ms).toBe(60000)
      expect(row.is_template).toBe(1)
      expect(row.is_active).toBe(0)
      expect(row.created_by).toBe('user-1')
      expect(row.workspace_id).toBe('ws-1')
    })
  })

  // ── listAll ───────────────────────────────────────────────────────────────

  describe('listAll', () => {
    it('returns all agents when no workspaceId given', () => {
      repo.create({ name: 'a1', displayName: 'Agent One', systemPrompt: 'sp', workspaceId: 'ws-1' })
      repo.create({ name: 'a2', displayName: 'Agent Two', systemPrompt: 'sp', workspaceId: 'ws-2' })
      repo.create({ name: 'a3', displayName: 'Agent Three', systemPrompt: 'sp' })

      expect(repo.listAll()).toHaveLength(3)
    })

    it('filters by workspaceId when provided', () => {
      repo.create({ name: 'a1', displayName: 'Agent One', systemPrompt: 'sp', workspaceId: 'ws-1' })
      repo.create({ name: 'a2', displayName: 'Agent Two', systemPrompt: 'sp', workspaceId: 'ws-1' })
      repo.create({ name: 'a3', displayName: 'Agent Three', systemPrompt: 'sp', workspaceId: 'ws-2' })

      const ws1 = repo.listAll('ws-1')
      expect(ws1).toHaveLength(2)
      expect(ws1.map(r => r.name).sort()).toEqual(['a1', 'a2'])
    })

    it('returns empty array when workspace has no agents', () => {
      expect(repo.listAll('ws-unknown')).toEqual([])
    })
  })

  // ── listActive ────────────────────────────────────────────────────────────

  describe('listActive', () => {
    it('returns only active agents across all workspaces when no workspaceId given', () => {
      repo.create({ name: 'active1', displayName: 'Active 1', systemPrompt: 'sp', isActive: 1 })
      repo.create({ name: 'inactive1', displayName: 'Inactive 1', systemPrompt: 'sp', isActive: 0 })

      const result = repo.listActive()
      expect(result).toHaveLength(1)
      expect(result[0].name).toBe('active1')
    })

    it('filters active agents by workspaceId', () => {
      repo.create({ name: 'active-ws1', displayName: 'Active WS1', systemPrompt: 'sp', isActive: 1, workspaceId: 'ws-1' })
      repo.create({ name: 'inactive-ws1', displayName: 'Inactive WS1', systemPrompt: 'sp', isActive: 0, workspaceId: 'ws-1' })
      repo.create({ name: 'active-ws2', displayName: 'Active WS2', systemPrompt: 'sp', isActive: 1, workspaceId: 'ws-2' })

      const result = repo.listActive('ws-1')
      expect(result).toHaveLength(1)
      expect(result[0].name).toBe('active-ws1')
    })

    it('returns empty array when no active agents in workspace', () => {
      repo.create({ name: 'inactive', displayName: 'Inactive', systemPrompt: 'sp', isActive: 0, workspaceId: 'ws-1' })
      expect(repo.listActive('ws-1')).toEqual([])
    })
  })

  // ── update ────────────────────────────────────────────────────────────────

  describe('update', () => {
    it('updates displayName and description', () => {
      const agent = repo.create({ name: 'upd', displayName: 'Old Name', systemPrompt: 'old prompt' })
      repo.update(agent.id, { displayName: 'New Name', description: 'Updated description' })
      const updated = repo.getById(agent.id)!
      expect(updated.display_name).toBe('New Name')
      expect(updated.description).toBe('Updated description')
    })

    it('updates systemPrompt', () => {
      const agent = repo.create({ name: 'sp-upd', displayName: 'SP Agent', systemPrompt: 'old' })
      repo.update(agent.id, { systemPrompt: 'new system prompt' })
      const updated = repo.getById(agent.id)!
      expect(updated.system_prompt).toBe('new system prompt')
    })

    it('updates llm fields', () => {
      const agent = repo.create({ name: 'llm-upd', displayName: 'LLM Agent', systemPrompt: 'sp' })
      repo.update(agent.id, {
        llmProvider: 'openai',
        llmModel: 'gpt-4',
        llmBaseUrl: 'https://api.openai.com',
      })
      const updated = repo.getById(agent.id)!
      expect(updated.llm_provider).toBe('openai')
      expect(updated.llm_model).toBe('gpt-4')
      expect(updated.llm_base_url).toBe('https://api.openai.com')
    })

    it('updates isActive flag', () => {
      const agent = repo.create({ name: 'toggle', displayName: 'Toggle', systemPrompt: 'sp', isActive: 1 })
      repo.update(agent.id, { isActive: 0 })
      expect(repo.getById(agent.id)!.is_active).toBe(0)
      repo.update(agent.id, { isActive: 1 })
      expect(repo.getById(agent.id)!.is_active).toBe(1)
    })

    it('does nothing when data is empty', () => {
      const agent = repo.create({ name: 'noop', displayName: 'Noop', systemPrompt: 'sp' })
      expect(() => repo.update(agent.id, {})).not.toThrow()
      const row = repo.getById(agent.id)!
      expect(row.display_name).toBe('Noop')
    })

    it('updates execution and maxToolRounds and timeoutMs', () => {
      const agent = repo.create({ name: 'exec-upd', displayName: 'Exec', systemPrompt: 'sp' })
      repo.update(agent.id, { execution: 'worker', maxToolRounds: 5, timeoutMs: 10000 })
      const updated = repo.getById(agent.id)!
      expect(updated.execution).toBe('worker')
      expect(updated.max_tool_rounds).toBe(5)
      expect(updated.timeout_ms).toBe(10000)
    })
  })

  // ── deleteById ────────────────────────────────────────────────────────────

  describe('deleteById', () => {
    it('removes the agent from the database', () => {
      const agent = repo.create({ name: 'del', displayName: 'Del', systemPrompt: 'sp' })
      repo.deleteById(agent.id)
      expect(repo.getById(agent.id)).toBeUndefined()
    })

    it('does not throw when id does not exist', () => {
      expect(() => repo.deleteById('ghost')).not.toThrow()
    })
  })
})
