import type Database from 'better-sqlite3'
import { randomUUID } from 'crypto'

export interface AgentConfig {
  id: string
  user_id: string | null
  workspace_id: string | null
  name: string
  description: string
  system_prompt: string
  capabilities: string
  llm_model: string
  is_active: 0 | 1
  is_template: 0 | 1
  created_at: string
  updated_at: string
}

export function createAgentConfigRepo(db: Database.Database) {
  return {
    create(data: {
      userId?: string; name: string; description: string;
      systemPrompt: string; capabilities: string[]; llmModel?: string; isTemplate?: boolean
    }): AgentConfig {
      const id = randomUUID()
      db.prepare(`
        INSERT INTO agent_configs (id, user_id, name, description, system_prompt, capabilities, llm_model, is_template)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      `).run(id, data.userId ?? null, data.name, data.description, data.systemPrompt,
        JSON.stringify(data.capabilities), data.llmModel ?? 'default', data.isTemplate ? 1 : 0)
      const row = this.getById(id)
      if (!row) throw new Error(`Insert succeeded but row ${id} not found`)
      return row
    },
    getById(id: string): AgentConfig | undefined {
      return db.prepare('SELECT * FROM agent_configs WHERE id = ?').get(id) as AgentConfig | undefined
    },
    getByUserId(userId: string): AgentConfig[] {
      return db.prepare('SELECT * FROM agent_configs WHERE user_id = ? AND is_active = 1 ORDER BY created_at')
        .all(userId) as AgentConfig[]
    },
    getGlobal(): AgentConfig[] {
      return db.prepare('SELECT * FROM agent_configs WHERE user_id IS NULL AND is_active = 1 ORDER BY created_at')
        .all() as AgentConfig[]
    },
    getTemplates(): AgentConfig[] {
      return db.prepare('SELECT * FROM agent_configs WHERE is_template = 1 ORDER BY name')
        .all() as AgentConfig[]
    },
    update(id: string, data: Partial<{ name: string; description: string; systemPrompt: string; capabilities: string[]; llmModel: string; isActive: boolean }>): void {
      const fields: string[] = []
      const values: unknown[] = []
      if (data.name !== undefined) { fields.push('name = ?'); values.push(data.name) }
      if (data.description !== undefined) { fields.push('description = ?'); values.push(data.description) }
      if (data.systemPrompt !== undefined) { fields.push('system_prompt = ?'); values.push(data.systemPrompt) }
      if (data.capabilities !== undefined) { fields.push('capabilities = ?'); values.push(JSON.stringify(data.capabilities)) }
      if (data.llmModel !== undefined) { fields.push('llm_model = ?'); values.push(data.llmModel) }
      if (data.isActive !== undefined) { fields.push('is_active = ?'); values.push(data.isActive ? 1 : 0) }
      if (fields.length === 0) return
      fields.push("updated_at = datetime('now')")
      values.push(id)
      db.prepare(`UPDATE agent_configs SET ${fields.join(', ')} WHERE id = ?`).run(...values)
    },
    delete(id: string): void {
      db.prepare('DELETE FROM agent_configs WHERE id = ?').run(id)
    },

    // --- Workspace-scoped methods ---
    createInWorkspace(data: {
      userId: string; workspaceId: string; name: string; description: string;
      systemPrompt: string; capabilities: string[]; llmModel?: string; isTemplate?: boolean
    }): AgentConfig {
      const id = randomUUID()
      db.prepare(`
        INSERT INTO agent_configs (id, user_id, workspace_id, name, description, system_prompt, capabilities, llm_model, is_template)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(id, data.userId, data.workspaceId, data.name, data.description, data.systemPrompt,
        JSON.stringify(data.capabilities), data.llmModel ?? 'default', data.isTemplate ? 1 : 0)
      const row = this.getById(id)
      if (!row) throw new Error(`Insert succeeded but row ${id} not found`)
      return row
    },
    getByWorkspace(workspaceId: string): AgentConfig[] {
      return db.prepare('SELECT * FROM agent_configs WHERE workspace_id = ? AND is_active = 1 ORDER BY created_at')
        .all(workspaceId) as AgentConfig[]
    }
  }
}
