import { describe, it, expect, beforeEach } from 'vitest'
import Database from 'better-sqlite3'
import { createTraceRepo } from '@main/database/repositories/traceRepo'

const TRACES_DDL = `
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
`

function makeDb() {
  const db = new Database(':memory:')
  db.exec(TRACES_DDL)
  return db
}

describe('traceRepo', () => {
  let db: Database.Database
  let repo: ReturnType<typeof createTraceRepo>

  beforeEach(() => {
    db = makeDb()
    repo = createTraceRepo(db)
  })

  // ── create + getById ───────────────────────────────────────────────────────

  describe('create + getById', () => {
    it('inserts a trace and retrieves it by id', () => {
      const row = repo.create({ userId: 'user-1' })

      expect(row.id).toBeTruthy()
      expect(row.user_id).toBe('user-1')
      expect(row.status).toBe('running')
      expect(row.workspace_id).toBeNull()
      expect(row.conversation_id).toBeNull()
      expect(row.room_id).toBeNull()
      expect(row.agent_name).toBeNull()
      expect(row.input_text).toBeNull()
      expect(row.total_prompt_tokens).toBe(0)
      expect(row.total_completion_tokens).toBe(0)
      expect(row.completed_at).toBeNull()

      const fetched = repo.getById(row.id)
      expect(fetched).toBeDefined()
      expect(fetched!.id).toBe(row.id)
    })

    it('returns undefined for unknown id', () => {
      expect(repo.getById('no-such-id')).toBeUndefined()
    })

    it('stores all optional fields correctly', () => {
      const row = repo.create({
        userId: 'user-2',
        workspaceId: 'ws-1',
        conversationId: 'conv-1',
        roomId: 'room-1',
        agentName: 'CodingAgent',
        inputText: 'Write a function',
      })

      expect(row.workspace_id).toBe('ws-1')
      expect(row.conversation_id).toBe('conv-1')
      expect(row.room_id).toBe('room-1')
      expect(row.agent_name).toBe('CodingAgent')
      expect(row.input_text).toBe('Write a function')
    })
  })

  // ── complete ──────────────────────────────────────────────────────────────

  describe('complete', () => {
    it('updates status and token counts', () => {
      const row = repo.create({ userId: 'user-1', agentName: 'ResearchAgent' })

      repo.complete(row.id, {
        status: 'completed',
        outputText: 'Here is the result',
        totalDurationMs: 1234,
        totalPromptTokens: 500,
        totalCompletionTokens: 300,
      })

      const updated = repo.getById(row.id)!
      expect(updated.status).toBe('completed')
      expect(updated.output_text).toBe('Here is the result')
      expect(updated.total_duration_ms).toBe(1234)
      expect(updated.total_prompt_tokens).toBe(500)
      expect(updated.total_completion_tokens).toBe(300)
      expect(updated.completed_at).not.toBeNull()
    })

    it('marks a trace as failed', () => {
      const row = repo.create({ userId: 'user-1' })
      repo.complete(row.id, { status: 'failed' })

      const updated = repo.getById(row.id)!
      expect(updated.status).toBe('failed')
      expect(updated.total_prompt_tokens).toBe(0)
      expect(updated.total_completion_tokens).toBe(0)
    })

    it('sets completed_at when completing', () => {
      const row = repo.create({ userId: 'user-1' })
      expect(row.completed_at).toBeNull()

      repo.complete(row.id, { status: 'completed' })
      const updated = repo.getById(row.id)!
      expect(updated.completed_at).toBeGreaterThan(0)
    })
  })

  // ── list ──────────────────────────────────────────────────────────────────

  describe('list', () => {
    beforeEach(() => {
      repo.create({ userId: 'user-1', workspaceId: 'ws-1', agentName: 'CodingAgent', roomId: 'room-A' })
      repo.create({ userId: 'user-1', workspaceId: 'ws-1', agentName: 'ResearchAgent', roomId: 'room-B' })
      repo.create({ userId: 'user-2', workspaceId: 'ws-2', agentName: 'CodingAgent', roomId: 'room-A' })
      const t4 = repo.create({ userId: 'user-1', workspaceId: 'ws-1', agentName: 'CodingAgent' })
      repo.complete(t4.id, { status: 'completed' })
    })

    it('returns all traces with no filter', () => {
      const rows = repo.list({})
      expect(rows).toHaveLength(4)
    })

    it('filters by workspaceId', () => {
      const rows = repo.list({ workspaceId: 'ws-1' })
      expect(rows).toHaveLength(3)
      expect(rows.every(r => r.workspace_id === 'ws-1')).toBe(true)
    })

    it('filters by agentName', () => {
      const rows = repo.list({ agentName: 'CodingAgent' })
      expect(rows).toHaveLength(3)
      expect(rows.every(r => r.agent_name === 'CodingAgent')).toBe(true)
    })

    it('filters by status', () => {
      const rows = repo.list({ status: 'completed' })
      expect(rows).toHaveLength(1)
      expect(rows[0].status).toBe('completed')
    })

    it('filters by roomId', () => {
      const rows = repo.list({ roomId: 'room-A' })
      expect(rows).toHaveLength(2)
      expect(rows.every(r => r.room_id === 'room-A')).toBe(true)
    })

    it('combines multiple filters', () => {
      const rows = repo.list({ workspaceId: 'ws-1', agentName: 'CodingAgent' })
      expect(rows).toHaveLength(2)
    })

    it('respects limit', () => {
      const rows = repo.list({ limit: 2 })
      expect(rows).toHaveLength(2)
    })

    it('respects offset for pagination', () => {
      const page1 = repo.list({ limit: 2, offset: 0 })
      const page2 = repo.list({ limit: 2, offset: 2 })
      expect(page1).toHaveLength(2)
      expect(page2).toHaveLength(2)
      // no overlap
      const ids1 = page1.map(r => r.id)
      const ids2 = page2.map(r => r.id)
      expect(ids1.some(id => ids2.includes(id))).toBe(false)
    })

    it('orders by created_at DESC', () => {
      const rows = repo.list({})
      for (let i = 1; i < rows.length; i++) {
        expect(rows[i - 1].created_at).toBeGreaterThanOrEqual(rows[i].created_at)
      }
    })

    it('defaults to limit 50', () => {
      // create 60 traces total (4 already exist)
      for (let i = 0; i < 56; i++) {
        repo.create({ userId: 'user-bulk' })
      }
      const rows = repo.list({})
      expect(rows).toHaveLength(50)
    })
  })

  // ── costSummary ───────────────────────────────────────────────────────────

  describe('costSummary', () => {
    it('aggregates tokens by agent_name', () => {
      const t1 = repo.create({ userId: 'u1', workspaceId: 'ws-1', agentName: 'CodingAgent' })
      repo.complete(t1.id, { status: 'completed', totalPromptTokens: 100, totalCompletionTokens: 50 })

      const t2 = repo.create({ userId: 'u1', workspaceId: 'ws-1', agentName: 'CodingAgent' })
      repo.complete(t2.id, { status: 'completed', totalPromptTokens: 200, totalCompletionTokens: 80 })

      const t3 = repo.create({ userId: 'u1', workspaceId: 'ws-1', agentName: 'ResearchAgent' })
      repo.complete(t3.id, { status: 'completed', totalPromptTokens: 300, totalCompletionTokens: 150 })

      const summary = repo.costSummary('ws-1')
      expect(summary).toHaveLength(2)

      const coding = summary.find(r => r.agent_name === 'CodingAgent')!
      expect(coding).toBeDefined()
      expect(coding.total_prompt_tokens).toBe(300)
      expect(coding.total_completion_tokens).toBe(130)
      expect(coding.trace_count).toBe(2)

      const research = summary.find(r => r.agent_name === 'ResearchAgent')!
      expect(research).toBeDefined()
      expect(research.total_prompt_tokens).toBe(300)
      expect(research.total_completion_tokens).toBe(150)
      expect(research.trace_count).toBe(1)
    })

    it('returns all workspaces when no workspaceId given', () => {
      const t1 = repo.create({ userId: 'u1', workspaceId: 'ws-1', agentName: 'CodingAgent' })
      repo.complete(t1.id, { status: 'completed', totalPromptTokens: 100, totalCompletionTokens: 50 })

      const t2 = repo.create({ userId: 'u1', workspaceId: 'ws-2', agentName: 'CodingAgent' })
      repo.complete(t2.id, { status: 'completed', totalPromptTokens: 200, totalCompletionTokens: 80 })

      const summary = repo.costSummary()
      const coding = summary.find(r => r.agent_name === 'CodingAgent')!
      expect(coding.total_prompt_tokens).toBe(300)
      expect(coding.trace_count).toBe(2)
    })

    it('returns empty array when no traces exist', () => {
      expect(repo.costSummary('ws-empty')).toEqual([])
    })
  })
})
