import type Database from 'better-sqlite3'
import { randomUUID } from 'crypto'

export interface SpanRow {
  id: string
  trace_id: string
  parent_span_id: string | null
  seq: number
  agent_name: string
  span_type: string
  name: string
  input: string | null
  output: string | null
  status: string
  duration_ms: number | null
  prompt_tokens: number
  completion_tokens: number
  metadata: string | null
  created_at: number
  completed_at: number | null
}

export function createSpanRepo(db: Database.Database) {
  return {
    nextSeq(traceId: string, parentSpanId?: string): number {
      let row: { max_seq: number | null } | undefined
      if (parentSpanId !== undefined) {
        row = db.prepare(`
          SELECT MAX(seq) AS max_seq FROM spans
          WHERE trace_id = ? AND parent_span_id = ?
        `).get(traceId, parentSpanId) as { max_seq: number | null } | undefined
      } else {
        row = db.prepare(`
          SELECT MAX(seq) AS max_seq FROM spans
          WHERE trace_id = ? AND parent_span_id IS NULL
        `).get(traceId) as { max_seq: number | null } | undefined
      }
      return (row?.max_seq ?? -1) + 1
    },

    create(data: {
      traceId: string
      parentSpanId?: string
      seq?: number
      agentName: string
      spanType: string
      name: string
      input?: string
    }): SpanRow {
      const id = randomUUID()
      const seq = data.seq ?? this.nextSeq(data.traceId, data.parentSpanId)
      db.prepare(`
        INSERT INTO spans (id, trace_id, parent_span_id, seq, agent_name, span_type, name, input)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        id,
        data.traceId,
        data.parentSpanId ?? null,
        seq,
        data.agentName,
        data.spanType,
        data.name,
        data.input ?? null,
      )
      const row = this.getById(id)
      if (!row) throw new Error(`Insert succeeded but span ${id} not found`)
      return row
    },

    getById(id: string): SpanRow | undefined {
      return db.prepare('SELECT * FROM spans WHERE id = ?').get(id) as SpanRow | undefined
    },

    complete(id: string, data: {
      status: string
      output?: string
      durationMs?: number
      promptTokens?: number
      completionTokens?: number
      metadata?: string
    }): void {
      db.prepare(`
        UPDATE spans
        SET status = ?,
            output = ?,
            duration_ms = ?,
            prompt_tokens = ?,
            completion_tokens = ?,
            metadata = ?,
            completed_at = unixepoch()
        WHERE id = ?
      `).run(
        data.status,
        data.output ?? null,
        data.durationMs ?? null,
        data.promptTokens ?? 0,
        data.completionTokens ?? 0,
        data.metadata ?? null,
        id,
      )
    },

    listByTrace(traceId: string): SpanRow[] {
      return db.prepare(`
        SELECT * FROM spans
        WHERE trace_id = ?
        ORDER BY seq
      `).all(traceId) as SpanRow[]
    },
  }
}
