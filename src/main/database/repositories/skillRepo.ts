import type Database from 'better-sqlite3'
import { randomUUID } from 'crypto'

export interface SkillRow {
  id: string
  name: string
  display_name: string
  description: string
  content: string
  version: number
  tags: string
  source: string
  file_path: string | null
  allowed_tools: string
  allowed_agents: string
  auto_approve: number
  is_active: number
  created_by: string | null
  workspace_id: string | null
  created_at: number
  updated_at: number
}

export function createSkillRepo(db: Database.Database) {
  return {
    create(data: {
      name: string
      displayName: string
      description: string
      content: string
      source: string
      filePath?: string
      tags?: string
      allowedTools?: string
      allowedAgents?: string
      workspaceId?: string
      createdBy?: string
    }): SkillRow {
      const id = randomUUID()
      db.prepare(`
        INSERT INTO skills (id, name, display_name, description, content, source, file_path, tags, allowed_tools, allowed_agents, workspace_id, created_by)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        id,
        data.name,
        data.displayName,
        data.description,
        data.content,
        data.source,
        data.filePath ?? null,
        data.tags ?? '[]',
        data.allowedTools ?? '[]',
        data.allowedAgents ?? '[]',
        data.workspaceId ?? null,
        data.createdBy ?? null,
      )
      const row = this.getById(id)
      if (!row) throw new Error(`Insert succeeded but row ${id} not found`)
      return row
    },

    getById(id: string): SkillRow | undefined {
      return db.prepare('SELECT * FROM skills WHERE id = ?').get(id) as SkillRow | undefined
    },

    getByNameAndWorkspace(name: string, workspaceId?: string): SkillRow | undefined {
      if (workspaceId !== undefined) {
        return db.prepare('SELECT * FROM skills WHERE name = ? AND workspace_id = ?')
          .get(name, workspaceId) as SkillRow | undefined
      }
      return db.prepare('SELECT * FROM skills WHERE name = ? AND workspace_id IS NULL')
        .get(name) as SkillRow | undefined
    },

    listByWorkspace(workspaceId: string): SkillRow[] {
      return db.prepare('SELECT * FROM skills WHERE workspace_id = ? ORDER BY name')
        .all(workspaceId) as SkillRow[]
    },

    listAll(): SkillRow[] {
      return db.prepare('SELECT * FROM skills ORDER BY name').all() as SkillRow[]
    },

    listActive(workspaceId?: string): SkillRow[] {
      if (workspaceId !== undefined) {
        return db.prepare('SELECT * FROM skills WHERE is_active = 1 AND workspace_id = ? ORDER BY name')
          .all(workspaceId) as SkillRow[]
      }
      return db.prepare('SELECT * FROM skills WHERE is_active = 1 ORDER BY name').all() as SkillRow[]
    },

    updateContent(id: string, newContent: string, changeNote?: string): void {
      db.transaction(() => {
        const row = this.getById(id)
        if (!row) return

        // Save old content to skill_versions
        const versionId = randomUUID()
        db.prepare(`
          INSERT INTO skill_versions (id, skill_id, version, content, change_note)
          VALUES (?, ?, ?, ?, ?)
        `).run(versionId, id, row.version, row.content, changeNote ?? null)

        // Bump version and update content
        db.prepare(`
          UPDATE skills SET content = ?, version = version + 1, updated_at = unixepoch()
          WHERE id = ?
        `).run(newContent, id)
      })()
    },

    update(id: string, data: Partial<{
      displayName: string
      description: string
      tags: string
      allowedTools: string
      allowedAgents: string
      autoApprove: number
      isActive: number
    }>): void {
      const fields: string[] = []
      const values: unknown[] = []

      if (data.displayName !== undefined) { fields.push('display_name = ?'); values.push(data.displayName) }
      if (data.description !== undefined) { fields.push('description = ?'); values.push(data.description) }
      if (data.tags !== undefined) { fields.push('tags = ?'); values.push(data.tags) }
      if (data.allowedTools !== undefined) { fields.push('allowed_tools = ?'); values.push(data.allowedTools) }
      if (data.allowedAgents !== undefined) { fields.push('allowed_agents = ?'); values.push(data.allowedAgents) }
      if (data.autoApprove !== undefined) { fields.push('auto_approve = ?'); values.push(data.autoApprove) }
      if (data.isActive !== undefined) { fields.push('is_active = ?'); values.push(data.isActive) }

      if (fields.length === 0) return

      fields.push('updated_at = unixepoch()')
      values.push(id)
      db.prepare(`UPDATE skills SET ${fields.join(', ')} WHERE id = ?`).run(...values)
    },

    deleteById(id: string): void {
      db.prepare('DELETE FROM skills WHERE id = ?').run(id)
    },

    toggleActive(id: string, isActive: boolean): void {
      db.prepare('UPDATE skills SET is_active = ?, updated_at = unixepoch() WHERE id = ?')
        .run(isActive ? 1 : 0, id)
    },
  }
}
