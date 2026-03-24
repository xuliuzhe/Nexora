import { describe, it, expect, beforeEach } from 'vitest'
import Database from 'better-sqlite3'
import { createSpanRepo } from '@main/database/repositories/spanRepo'

const SPANS_DDL = `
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
  completed_at INTEGER
);
`

function makeDb() {
  const db = new Database(':memory:')
  db.exec(SPANS_DDL)
  return db
}

describe('spanRepo', () => {
  let db: Database.Database
  let repo: ReturnType<typeof createSpanRepo>

  beforeEach(() => {
    db = makeDb()
    repo = createSpanRepo(db)
  })

  // ── create + getById ───────────────────────────────────────────────────────

  describe('create + getById', () => {
    it('inserts a span and retrieves it by id', () => {
      const row = repo.create({
        traceId: 'trace-1',
        agentName: 'CodingAgent',
        spanType: 'llm',
        name: 'generate code',
      })

      expect(row.id).toBeTruthy()
      expect(row.trace_id).toBe('trace-1')
      expect(row.agent_name).toBe('CodingAgent')
      expect(row.span_type).toBe('llm')
      expect(row.name).toBe('generate code')
      expect(row.status).toBe('running')
      expect(row.parent_span_id).toBeNull()
      expect(row.input).toBeNull()
      expect(row.output).toBeNull()
      expect(row.duration_ms).toBeNull()
      expect(row.prompt_tokens).toBe(0)
      expect(row.completion_tokens).toBe(0)
      expect(row.metadata).toBeNull()
      expect(row.completed_at).toBeNull()

      const fetched = repo.getById(row.id)
      expect(fetched).toBeDefined()
      expect(fetched!.id).toBe(row.id)
    })

    it('returns undefined for unknown id', () => {
      expect(repo.getById('no-such-id')).toBeUndefined()
    })

    it('stores optional fields correctly', () => {
      const parent = repo.create({
        traceId: 'trace-1',
        agentName: 'DirectorAgent',
        spanType: 'plan',
        name: 'create plan',
      })
      const child = repo.create({
        traceId: 'trace-1',
        parentSpanId: parent.id,
        agentName: 'WorkerAgent',
        spanType: 'tool',
        name: 'run command',
        input: '{"cmd": "ls"}',
      })

      expect(child.parent_span_id).toBe(parent.id)
      expect(child.input).toBe('{"cmd": "ls"}')
    })

    it('accepts explicit seq value', () => {
      const row = repo.create({
        traceId: 'trace-1',
        seq: 42,
        agentName: 'CodingAgent',
        spanType: 'llm',
        name: 'step',
      })
      expect(row.seq).toBe(42)
    })
  })

  // ── nextSeq ────────────────────────────────────────────────────────────────

  describe('nextSeq', () => {
    it('returns 0 for first root span', () => {
      expect(repo.nextSeq('trace-1')).toBe(0)
    })

    it('auto-increments seq for root spans', () => {
      repo.create({ traceId: 'trace-1', agentName: 'A', spanType: 'llm', name: 'step1' })
      expect(repo.nextSeq('trace-1')).toBe(1)
      repo.create({ traceId: 'trace-1', agentName: 'A', spanType: 'llm', name: 'step2' })
      expect(repo.nextSeq('trace-1')).toBe(2)
    })

    it('returns 0 for first child of a parent', () => {
      const parent = repo.create({ traceId: 'trace-1', agentName: 'A', spanType: 'plan', name: 'parent' })
      expect(repo.nextSeq('trace-1', parent.id)).toBe(0)
    })

    it('increments seq within same parent independently', () => {
      const parent = repo.create({ traceId: 'trace-1', agentName: 'A', spanType: 'plan', name: 'parent' })
      repo.create({ traceId: 'trace-1', parentSpanId: parent.id, agentName: 'A', spanType: 'tool', name: 'child1' })
      repo.create({ traceId: 'trace-1', parentSpanId: parent.id, agentName: 'A', spanType: 'tool', name: 'child2' })
      expect(repo.nextSeq('trace-1', parent.id)).toBe(2)
    })

    it('does not share seq counter across different traces', () => {
      repo.create({ traceId: 'trace-1', agentName: 'A', spanType: 'llm', name: 's1' })
      repo.create({ traceId: 'trace-1', agentName: 'A', spanType: 'llm', name: 's2' })
      expect(repo.nextSeq('trace-2')).toBe(0)
    })
  })

  // ── complete ──────────────────────────────────────────────────────────────

  describe('complete', () => {
    it('updates all completion fields', () => {
      const row = repo.create({ traceId: 'trace-1', agentName: 'CodingAgent', spanType: 'llm', name: 'gen' })

      repo.complete(row.id, {
        status: 'completed',
        output: 'function hello() {}',
        durationMs: 450,
        promptTokens: 200,
        completionTokens: 100,
        metadata: '{"model":"claude-3"}',
      })

      const updated = repo.getById(row.id)!
      expect(updated.status).toBe('completed')
      expect(updated.output).toBe('function hello() {}')
      expect(updated.duration_ms).toBe(450)
      expect(updated.prompt_tokens).toBe(200)
      expect(updated.completion_tokens).toBe(100)
      expect(updated.metadata).toBe('{"model":"claude-3"}')
      expect(updated.completed_at).not.toBeNull()
    })

    it('marks a span as failed with minimal data', () => {
      const row = repo.create({ traceId: 'trace-1', agentName: 'CodingAgent', spanType: 'tool', name: 'run' })
      repo.complete(row.id, { status: 'failed' })

      const updated = repo.getById(row.id)!
      expect(updated.status).toBe('failed')
      expect(updated.prompt_tokens).toBe(0)
      expect(updated.completion_tokens).toBe(0)
      expect(updated.output).toBeNull()
      expect(updated.metadata).toBeNull()
    })

    it('sets completed_at on completion', () => {
      const row = repo.create({ traceId: 'trace-1', agentName: 'CodingAgent', spanType: 'llm', name: 'gen' })
      expect(row.completed_at).toBeNull()

      repo.complete(row.id, { status: 'completed' })
      const updated = repo.getById(row.id)!
      expect(updated.completed_at).toBeGreaterThan(0)
    })
  })

  // ── listByTrace ───────────────────────────────────────────────────────────

  describe('listByTrace', () => {
    it('returns spans ordered by seq', () => {
      repo.create({ traceId: 'trace-1', seq: 2, agentName: 'A', spanType: 'llm', name: 'third' })
      repo.create({ traceId: 'trace-1', seq: 0, agentName: 'A', spanType: 'llm', name: 'first' })
      repo.create({ traceId: 'trace-1', seq: 1, agentName: 'A', spanType: 'llm', name: 'second' })

      const rows = repo.listByTrace('trace-1')
      expect(rows).toHaveLength(3)
      expect(rows[0].name).toBe('first')
      expect(rows[1].name).toBe('second')
      expect(rows[2].name).toBe('third')
    })

    it('only returns spans for the given traceId', () => {
      repo.create({ traceId: 'trace-1', agentName: 'A', spanType: 'llm', name: 'span-A' })
      repo.create({ traceId: 'trace-1', agentName: 'A', spanType: 'llm', name: 'span-B' })
      repo.create({ traceId: 'trace-2', agentName: 'A', spanType: 'llm', name: 'span-C' })

      const rows = repo.listByTrace('trace-1')
      expect(rows).toHaveLength(2)
      expect(rows.every(r => r.trace_id === 'trace-1')).toBe(true)
    })

    it('returns empty array when no spans exist for trace', () => {
      expect(repo.listByTrace('no-such-trace')).toEqual([])
    })

    it('auto-assigns seq in order so listByTrace returns creation order', () => {
      const s1 = repo.create({ traceId: 'trace-1', agentName: 'A', spanType: 'llm', name: 'first' })
      const s2 = repo.create({ traceId: 'trace-1', agentName: 'A', spanType: 'llm', name: 'second' })
      const s3 = repo.create({ traceId: 'trace-1', agentName: 'A', spanType: 'llm', name: 'third' })

      expect(s1.seq).toBe(0)
      expect(s2.seq).toBe(1)
      expect(s3.seq).toBe(2)

      const rows = repo.listByTrace('trace-1')
      expect(rows.map(r => r.name)).toEqual(['first', 'second', 'third'])
    })
  })
})
