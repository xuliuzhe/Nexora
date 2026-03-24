import type Database from 'better-sqlite3'
import { randomUUID } from 'crypto'

export interface AgentRow {
  id: string
  name: string
  display_name: string
  avatar: string | null
  description: string | null
  system_prompt: string
  llm_provider: string | null
  llm_model: string | null
  llm_api_key_encrypted: string | null
  llm_base_url: string | null
  allowed_tools: string
  execution: string
  max_tool_rounds: number
  timeout_ms: number
  role: string
  is_template: number
  is_active: number
  personality_json: string | null
  source: string | null
  file_path: string | null
  superior_name: string | null
  created_by: string | null
  workspace_id: string | null
  created_at: number
  updated_at: number
}

export function createAgentRepo(db: Database.Database) {
  return {
    create(data: {
      name: string
      displayName: string
      systemPrompt: string
      avatar?: string
      description?: string
      role?: string
      llmProvider?: string
      llmModel?: string
      llmBaseUrl?: string
      allowedTools?: string
      execution?: string
      maxToolRounds?: number
      timeoutMs?: number
      isTemplate?: number
      isActive?: number
      personalityJson?: string
      source?: string
      filePath?: string
      superiorName?: string
      createdBy?: string
      workspaceId?: string
    }): AgentRow {
      const id = randomUUID()
      db.prepare(`
        INSERT INTO agents (
          id, name, display_name, system_prompt, avatar, description, role,
          llm_provider, llm_model, llm_base_url, allowed_tools, execution,
          max_tool_rounds, timeout_ms, is_template, is_active,
          personality_json, source, file_path, superior_name,
          created_by, workspace_id
        )
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        id,
        data.name,
        data.displayName,
        data.systemPrompt,
        data.avatar ?? null,
        data.description ?? null,
        data.role ?? 'executor',
        data.llmProvider ?? null,
        data.llmModel ?? null,
        data.llmBaseUrl ?? null,
        data.allowedTools ?? '[]',
        data.execution ?? 'main',
        data.maxToolRounds ?? 20,
        data.timeoutMs ?? 300000,
        data.isTemplate ?? 0,
        data.isActive ?? 1,
        data.personalityJson ?? null,
        data.source ?? 'builtin',
        data.filePath ?? null,
        data.superiorName ?? null,
        data.createdBy ?? null,
        data.workspaceId ?? null,
      )
      const row = this.getById(id)
      if (!row) throw new Error(`Insert succeeded but row ${id} not found`)
      return row
    },

    getById(id: string): AgentRow | undefined {
      return db.prepare('SELECT * FROM agents WHERE id = ?').get(id) as AgentRow | undefined
    },

    getByName(name: string, workspaceId?: string): AgentRow | undefined {
      if (workspaceId !== undefined) {
        return db.prepare('SELECT * FROM agents WHERE name = ? AND workspace_id = ?')
          .get(name, workspaceId) as AgentRow | undefined
      }
      return db.prepare('SELECT * FROM agents WHERE name = ?').get(name) as AgentRow | undefined
    },

    listAll(workspaceId?: string): AgentRow[] {
      if (workspaceId !== undefined) {
        return db.prepare('SELECT * FROM agents WHERE workspace_id = ? ORDER BY display_name')
          .all(workspaceId) as AgentRow[]
      }
      return db.prepare('SELECT * FROM agents ORDER BY display_name').all() as AgentRow[]
    },

    listActive(workspaceId?: string): AgentRow[] {
      if (workspaceId !== undefined) {
        return db.prepare('SELECT * FROM agents WHERE is_active = 1 AND workspace_id = ? ORDER BY display_name')
          .all(workspaceId) as AgentRow[]
      }
      return db.prepare('SELECT * FROM agents WHERE is_active = 1 ORDER BY display_name').all() as AgentRow[]
    },

    update(id: string, data: Partial<{
      displayName: string
      avatar: string
      description: string
      systemPrompt: string
      llmProvider: string
      llmModel: string
      llmBaseUrl: string
      allowedTools: string
      execution: string
      maxToolRounds: number
      timeoutMs: number
      role: string
      isActive: number
      isTemplate: number
      personalityJson: string
      source: string
      filePath: string
      superiorName: string
    }>): void {
      const fields: string[] = []
      const values: unknown[] = []

      if (data.displayName !== undefined)    { fields.push('display_name = ?');    values.push(data.displayName) }
      if (data.avatar !== undefined)          { fields.push('avatar = ?');           values.push(data.avatar) }
      if (data.description !== undefined)     { fields.push('description = ?');     values.push(data.description) }
      if (data.systemPrompt !== undefined)    { fields.push('system_prompt = ?');   values.push(data.systemPrompt) }
      if (data.llmProvider !== undefined)     { fields.push('llm_provider = ?');    values.push(data.llmProvider) }
      if (data.llmModel !== undefined)        { fields.push('llm_model = ?');       values.push(data.llmModel) }
      if (data.llmBaseUrl !== undefined)      { fields.push('llm_base_url = ?');    values.push(data.llmBaseUrl) }
      if (data.allowedTools !== undefined)    { fields.push('allowed_tools = ?');   values.push(data.allowedTools) }
      if (data.execution !== undefined)       { fields.push('execution = ?');       values.push(data.execution) }
      if (data.maxToolRounds !== undefined)   { fields.push('max_tool_rounds = ?'); values.push(data.maxToolRounds) }
      if (data.timeoutMs !== undefined)       { fields.push('timeout_ms = ?');      values.push(data.timeoutMs) }
      if (data.role !== undefined)            { fields.push('role = ?');             values.push(data.role) }
      if (data.isActive !== undefined)        { fields.push('is_active = ?');       values.push(data.isActive) }
      if (data.isTemplate !== undefined)      { fields.push('is_template = ?');     values.push(data.isTemplate) }
      if (data.personalityJson !== undefined) { fields.push('personality_json = ?'); values.push(data.personalityJson) }
      if (data.source !== undefined)          { fields.push('source = ?');           values.push(data.source) }
      if (data.filePath !== undefined)        { fields.push('file_path = ?');        values.push(data.filePath) }
      if (data.superiorName !== undefined)    { fields.push('superior_name = ?');    values.push(data.superiorName) }

      if (fields.length === 0) return

      fields.push('updated_at = unixepoch()')
      values.push(id)
      db.prepare(`UPDATE agents SET ${fields.join(', ')} WHERE id = ?`).run(...values)
    },

    deleteById(id: string): void {
      db.prepare('DELETE FROM agents WHERE id = ?').run(id)
    },
  }
}
