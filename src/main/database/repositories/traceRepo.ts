import type Database from 'better-sqlite3'
import { randomUUID } from 'crypto'

export interface TraceRow {
  id: string
  conversation_id: string | null
  room_id: string | null
  agent_name: string | null
  user_id: string
  workspace_id: string | null
  input_text: string | null
  output_text: string | null
  status: string
  total_duration_ms: number | null
  total_prompt_tokens: number
  total_completion_tokens: number
  created_at: number
  completed_at: number | null
}

export interface CostSummaryRow {
  agent_name: string | null
  total_prompt_tokens: number
  total_completion_tokens: number
  trace_count: number
}

export function createTraceRepo(db: Database.Database) {
  return {
    create(data: {
      userId: string
      workspaceId?: string
      conversationId?: string
      roomId?: string
      agentName?: string
      inputText?: string
    }): TraceRow {
      const id = randomUUID()
      db.prepare(`
        INSERT INTO traces (id, user_id, workspace_id, conversation_id, room_id, agent_name, input_text)
        VALUES (?, ?, ?, ?, ?, ?, ?)
      `).run(
        id,
        data.userId,
        data.workspaceId ?? null,
        data.conversationId ?? null,
        data.roomId ?? null,
        data.agentName ?? null,
        data.inputText ?? null,
      )
      const row = this.getById(id)
      if (!row) throw new Error(`Insert succeeded but trace ${id} not found`)
      return row
    },

    getById(id: string): TraceRow | undefined {
      return db.prepare('SELECT * FROM traces WHERE id = ?').get(id) as TraceRow | undefined
    },

    complete(id: string, data: {
      status: string
      outputText?: string
      totalDurationMs?: number
      totalPromptTokens?: number
      totalCompletionTokens?: number
    }): void {
      db.prepare(`
        UPDATE traces
        SET status = ?,
            output_text = ?,
            total_duration_ms = ?,
            total_prompt_tokens = ?,
            total_completion_tokens = ?,
            completed_at = unixepoch()
        WHERE id = ?
      `).run(
        data.status,
        data.outputText ?? null,
        data.totalDurationMs ?? null,
        data.totalPromptTokens ?? 0,
        data.totalCompletionTokens ?? 0,
        id,
      )
    },

    list(filter: {
      workspaceId?: string
      agentName?: string
      status?: string
      roomId?: string
      limit?: number
      offset?: number
    }): TraceRow[] {
      const conditions: string[] = []
      const params: unknown[] = []

      if (filter.workspaceId !== undefined) {
        conditions.push('workspace_id = ?')
        params.push(filter.workspaceId)
      }
      if (filter.agentName !== undefined) {
        conditions.push('agent_name = ?')
        params.push(filter.agentName)
      }
      if (filter.status !== undefined) {
        conditions.push('status = ?')
        params.push(filter.status)
      }
      if (filter.roomId !== undefined) {
        conditions.push('room_id = ?')
        params.push(filter.roomId)
      }

      const where = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : ''
      const limit = filter.limit ?? 50
      const offset = filter.offset ?? 0

      params.push(limit, offset)

      return db.prepare(`
        SELECT * FROM traces
        ${where}
        ORDER BY created_at DESC
        LIMIT ? OFFSET ?
      `).all(...params) as TraceRow[]
    },

    costSummary(workspaceId?: string): CostSummaryRow[] {
      if (workspaceId !== undefined) {
        return db.prepare(`
          SELECT
            agent_name,
            SUM(total_prompt_tokens) AS total_prompt_tokens,
            SUM(total_completion_tokens) AS total_completion_tokens,
            COUNT(*) AS trace_count
          FROM traces
          WHERE created_at >= unixepoch() - 86400
            AND workspace_id = ?
          GROUP BY agent_name
        `).all(workspaceId) as CostSummaryRow[]
      }
      return db.prepare(`
        SELECT
          agent_name,
          SUM(total_prompt_tokens) AS total_prompt_tokens,
          SUM(total_completion_tokens) AS total_completion_tokens,
          COUNT(*) AS trace_count
        FROM traces
        WHERE created_at >= unixepoch() - 86400
        GROUP BY agent_name
      `).all() as CostSummaryRow[]
    },
  }
}
