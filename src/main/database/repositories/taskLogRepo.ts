/**
 * @deprecated task_logs 表现已重命名为 _legacy_task_logs（见迁移 v5→v6）。
 * 新的执行记录系统使用 traces / spans 表，请通过 TraceLogger 和 traceRepo/spanRepo 操作。
 * 本模块保留用于向后兼容，将在下个大版本移除。
 */
import type Database from 'better-sqlite3'
import { randomUUID } from 'crypto'

export interface TaskLog {
  id: string
  conversation_id: string
  user_id: string
  workspace_id: string | null
  agent_name: string
  task_type: string
  input_summary: string | null
  output_summary: string | null
  status: 'pending' | 'running' | 'completed' | 'failed' | 'cancelled'
  duration_ms: number | null
  prompt_tokens: number
  completion_tokens: number
  llm_model: string | null
  parent_task_id: string | null
  agent_layer: 'director' | 'manager' | 'worker' | null
  plan_step_id: string | null
  created_at: string
  completed_at: string | null
}

/** Returns true when the _legacy_task_logs table exists (i.e. migrated from an older DB). */
function legacyTableExists(db: Database.Database): boolean {
  const row = db.prepare(
    "SELECT name FROM sqlite_master WHERE type='table' AND name='_legacy_task_logs'"
  ).get()
  return !!row
}

export function createTaskLogRepo(db: Database.Database) {
  return {
    create(data: {
      conversationId: string; userId: string; agentName: string; taskType: string;
      inputSummary?: string; llmModel?: string
    }): TaskLog {
      if (!legacyTableExists(db)) throw new Error('_legacy_task_logs table does not exist on fresh installs; use TraceLogger instead')
      const id = randomUUID()
      db.prepare(`
        INSERT INTO _legacy_task_logs (id, conversation_id, user_id, agent_name, task_type, input_summary, status, llm_model)
        VALUES (?, ?, ?, ?, ?, ?, 'pending', ?)
      `).run(id, data.conversationId, data.userId, data.agentName, data.taskType, data.inputSummary ?? null, data.llmModel ?? null)
      const row = this.getById(id)
      if (!row) throw new Error(`Insert succeeded but row ${id} not found`)
      return row
    },
    getById(id: string): TaskLog | undefined {
      if (!legacyTableExists(db)) return undefined
      return db.prepare('SELECT * FROM _legacy_task_logs WHERE id = ?').get(id) as TaskLog | undefined
    },
    getByConversation(conversationId: string): TaskLog[] {
      if (!legacyTableExists(db)) return []
      return db.prepare('SELECT * FROM _legacy_task_logs WHERE conversation_id = ? ORDER BY created_at')
        .all(conversationId) as TaskLog[]
    },
    getByUserId(userId: string, limit = 50): TaskLog[] {
      if (!legacyTableExists(db)) return []
      return db.prepare('SELECT * FROM _legacy_task_logs WHERE user_id = ? ORDER BY created_at DESC LIMIT ?')
        .all(userId, limit) as TaskLog[]
    },
    getToday(): TaskLog[] {
      if (!legacyTableExists(db)) return []
      return db.prepare("SELECT * FROM _legacy_task_logs WHERE created_at >= date('now') ORDER BY created_at DESC")
        .all() as TaskLog[]
    },
    updateStatus(id: string, status: string, data?: { outputSummary?: string; durationMs?: number; promptTokens?: number; completionTokens?: number }): void {
      if (!legacyTableExists(db)) return
      const fields = ['status = ?']
      const values: unknown[] = [status]
      if (status === 'completed' || status === 'failed' || status === 'cancelled') {
        fields.push("completed_at = datetime('now')")
      }
      if (data?.outputSummary !== undefined) { fields.push('output_summary = ?'); values.push(data.outputSummary) }
      if (data?.durationMs !== undefined) { fields.push('duration_ms = ?'); values.push(data.durationMs) }
      if (data?.promptTokens !== undefined) { fields.push('prompt_tokens = ?'); values.push(data.promptTokens) }
      if (data?.completionTokens !== undefined) { fields.push('completion_tokens = ?'); values.push(data.completionTokens) }
      values.push(id)
      db.prepare(`UPDATE _legacy_task_logs SET ${fields.join(', ')} WHERE id = ?`).run(...values)
    },

    // --- Workspace-scoped methods ---
    createInWorkspace(data: {
      conversationId: string; userId: string; workspaceId: string; agentName: string; taskType: string;
      inputSummary?: string; llmModel?: string
    }): TaskLog {
      if (!legacyTableExists(db)) throw new Error('_legacy_task_logs table does not exist on fresh installs; use TraceLogger instead')
      const id = randomUUID()
      db.prepare(`
        INSERT INTO _legacy_task_logs (id, conversation_id, user_id, workspace_id, agent_name, task_type, input_summary, status, llm_model)
        VALUES (?, ?, ?, ?, ?, ?, ?, 'pending', ?)
      `).run(id, data.conversationId, data.userId, data.workspaceId, data.agentName, data.taskType, data.inputSummary ?? null, data.llmModel ?? null)
      const row = this.getById(id)
      if (!row) throw new Error(`Insert succeeded but row ${id} not found`)
      return row
    },
    getByWorkspace(workspaceId: string, limit = 50): TaskLog[] {
      if (!legacyTableExists(db)) return []
      return db.prepare('SELECT * FROM _legacy_task_logs WHERE workspace_id = ? ORDER BY created_at DESC LIMIT ?')
        .all(workspaceId, limit) as TaskLog[]
    },
    getTodayByWorkspace(workspaceId: string): TaskLog[] {
      if (!legacyTableExists(db)) return []
      return db.prepare("SELECT * FROM _legacy_task_logs WHERE workspace_id = ? AND created_at >= date('now') ORDER BY created_at DESC")
        .all(workspaceId) as TaskLog[]
    }
  }
}
