import { describe, it, expect, beforeEach } from 'vitest'
import Database from 'better-sqlite3'
import { createTraceRepo } from '@main/database/repositories/traceRepo'
import { createSpanRepo } from '@main/database/repositories/spanRepo'
import { TraceLogger } from '@main/log/TraceLogger'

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

function makeLogger() {
  const db = new Database(':memory:')
  db.exec(TRACES_DDL)
  db.exec(SPANS_DDL)
  const traceRepo = createTraceRepo(db)
  const spanRepo = createSpanRepo(db)
  const logger = new TraceLogger(traceRepo, spanRepo)
  return { db, traceRepo, spanRepo, logger }
}

describe('TraceLogger', () => {
  describe('startTrace', () => {
    it('returns a non-empty traceId string', () => {
      const { logger } = makeLogger()
      const traceId = logger.startTrace({ userId: 'user-1' })
      expect(typeof traceId).toBe('string')
      expect(traceId.length).toBeGreaterThan(0)
    })

    it('creates a trace that can be retrieved via getTrace', () => {
      const { logger } = makeLogger()
      const traceId = logger.startTrace({ userId: 'user-1', agentName: 'CodingAgent' })
      const trace = logger.getTrace(traceId)
      expect(trace).toBeDefined()
      expect(trace!.id).toBe(traceId)
      expect(trace!.user_id).toBe('user-1')
      expect(trace!.agent_name).toBe('CodingAgent')
      expect(trace!.status).toBe('running')
    })
  })

  describe('startSpan / endSpan', () => {
    it('start and complete a span successfully', () => {
      const { logger } = makeLogger()
      const traceId = logger.startTrace({ userId: 'user-1' })
      const spanId = logger.startSpan(traceId, { agentName: 'CodingAgent', spanType: 'llm', name: 'generate-code' })

      expect(typeof spanId).toBe('string')
      expect(spanId.length).toBeGreaterThan(0)

      logger.endSpan(spanId, { status: 'completed', output: 'function hello() {}', promptTokens: 100, completionTokens: 50 })

      const span = logger.getSpan(spanId)
      expect(span).toBeDefined()
      expect(span!.status).toBe('completed')
      expect(span!.output).toBe('function hello() {}')
      expect(span!.prompt_tokens).toBe(100)
      expect(span!.completion_tokens).toBe(50)
      expect(span!.completed_at).not.toBeNull()
    })

    it('calculates durationMs automatically from start time when not provided', () => {
      const { logger } = makeLogger()
      const traceId = logger.startTrace({ userId: 'user-1' })
      const spanId = logger.startSpan(traceId, { agentName: 'CodingAgent', spanType: 'tool', name: 'run-command' })
      logger.endSpan(spanId, { status: 'completed' })
      const span = logger.getSpan(spanId)
      expect(span!.duration_ms).toBeGreaterThanOrEqual(0)
    })
  })

  describe('endTrace aggregates tokens', () => {
    it('sums prompt and completion tokens from all spans into the trace', () => {
      const { logger } = makeLogger()
      const traceId = logger.startTrace({ userId: 'user-1' })

      const span1 = logger.startSpan(traceId, { agentName: 'CodingAgent', spanType: 'llm', name: 'step-1' })
      logger.endSpan(span1, { status: 'completed', promptTokens: 200, completionTokens: 80 })

      const span2 = logger.startSpan(traceId, { agentName: 'CodingAgent', spanType: 'llm', name: 'step-2' })
      logger.endSpan(span2, { status: 'completed', promptTokens: 150, completionTokens: 60 })

      logger.endTrace(traceId, { status: 'completed', outputText: 'All done' })

      const trace = logger.getTrace(traceId)
      expect(trace!.status).toBe('completed')
      expect(trace!.total_prompt_tokens).toBe(350)
      expect(trace!.total_completion_tokens).toBe(140)
      expect(trace!.output_text).toBe('All done')
      expect(trace!.completed_at).not.toBeNull()
    })

    it('handles endTrace with zero tokens when no spans contributed tokens', () => {
      const { logger } = makeLogger()
      const traceId = logger.startTrace({ userId: 'user-1' })
      logger.endTrace(traceId, { status: 'failed' })
      const trace = logger.getTrace(traceId)
      expect(trace!.status).toBe('failed')
      expect(trace!.total_prompt_tokens).toBe(0)
      expect(trace!.total_completion_tokens).toBe(0)
    })
  })

  describe('onSpanUpdate emits events', () => {
    it('calls listener when a span starts', () => {
      const { logger } = makeLogger()
      const traceId = logger.startTrace({ userId: 'user-1' })
      const received: string[] = []
      logger.onSpanUpdate((span) => { received.push(span.id) })

      const spanId = logger.startSpan(traceId, { agentName: 'CodingAgent', spanType: 'llm', name: 'my-span' })
      expect(received).toContain(spanId)
    })

    it('calls listener when a span ends', () => {
      const { logger } = makeLogger()
      const traceId = logger.startTrace({ userId: 'user-1' })
      const statuses: string[] = []
      logger.onSpanUpdate((span) => { statuses.push(span.status) })

      const spanId = logger.startSpan(traceId, { agentName: 'CodingAgent', spanType: 'llm', name: 'my-span' })
      logger.endSpan(spanId, { status: 'completed' })

      expect(statuses).toContain('running')
      expect(statuses).toContain('completed')
    })

    it('unsubscribe returned function stops further events', () => {
      const { logger } = makeLogger()
      const traceId = logger.startTrace({ userId: 'user-1' })
      const received: string[] = []
      const unsub = logger.onSpanUpdate((span) => { received.push(span.id) })

      const span1 = logger.startSpan(traceId, { agentName: 'CodingAgent', spanType: 'llm', name: 'span-1' })
      expect(received).toContain(span1)

      unsub()
      const before = received.length
      logger.startSpan(traceId, { agentName: 'CodingAgent', spanType: 'llm', name: 'span-2' })
      expect(received.length).toBe(before)
    })

    it('calls onTraceUpdate listener when endTrace is called', () => {
      const { logger } = makeLogger()
      const traceId = logger.startTrace({ userId: 'user-1' })
      const traceIds: string[] = []
      logger.onTraceUpdate((trace) => { traceIds.push(trace.id) })

      logger.endTrace(traceId, { status: 'completed' })
      expect(traceIds).toContain(traceId)
    })
  })
})
