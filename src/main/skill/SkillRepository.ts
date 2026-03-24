import type Database from 'better-sqlite3'

export interface SkillConfig {
  name: string
  enabled: boolean
  workspaceId: string | null  // null = global
  configJson: string | null
}

/** Row shape as stored in SQLite */
interface SkillConfigRow {
  name: string
  enabled: number
  workspace_id: string | null
  config_json: string | null
}

function rowToConfig(row: SkillConfigRow): SkillConfig {
  return {
    name: row.name,
    enabled: row.enabled === 1,
    workspaceId: row.workspace_id,
    configJson: row.config_json,
  }
}

export class SkillRepository {
  constructor(private db: Database.Database) {}

  /**
   * Get config for a skill.
   * With workspaceId: first try workspace-specific row, fall back to global (workspace_id IS NULL).
   * Without workspaceId: return global row only.
   */
  getConfig(name: string, workspaceId?: string): SkillConfig | null {
    if (workspaceId !== undefined) {
      const row = this.db.prepare(
        'SELECT name, enabled, workspace_id, config_json FROM skill_configs WHERE name = ? AND workspace_id = ?'
      ).get(name, workspaceId) as SkillConfigRow | undefined
      if (row) return rowToConfig(row)
      // fall back to global
      const global = this.db.prepare(
        'SELECT name, enabled, workspace_id, config_json FROM skill_configs WHERE name = ? AND workspace_id IS NULL'
      ).get(name) as SkillConfigRow | undefined
      return global ? rowToConfig(global) : null
    }
    const row = this.db.prepare(
      'SELECT name, enabled, workspace_id, config_json FROM skill_configs WHERE name = ? AND workspace_id IS NULL'
    ).get(name) as SkillConfigRow | undefined
    return row ? rowToConfig(row) : null
  }

  /**
   * Set enabled state for a skill, creating the row if it does not exist (upsert).
   * Uses manual SELECT + INSERT/UPDATE to handle NULL workspace_id correctly,
   * since SQLite UNIQUE constraints treat NULL as not-equal-to-NULL.
   */
  setEnabled(name: string, enabled: boolean, workspaceId?: string): void {
    const wsId = workspaceId ?? null
    const enabledInt = enabled ? 1 : 0
    this._upsert(name, wsId, { enabled: enabledInt })
  }

  /**
   * List all configs, optionally filtered by workspace.
   * Passing workspaceId returns only workspace-specific rows (not global).
   * Omitting workspaceId returns every row (global + all workspaces).
   */
  listConfigs(workspaceId?: string): SkillConfig[] {
    if (workspaceId !== undefined) {
      return (this.db.prepare(
        'SELECT name, enabled, workspace_id, config_json FROM skill_configs WHERE workspace_id = ? ORDER BY name'
      ).all(workspaceId) as SkillConfigRow[]).map(rowToConfig)
    }
    return (this.db.prepare(
      'SELECT name, enabled, workspace_id, config_json FROM skill_configs ORDER BY name'
    ).all() as SkillConfigRow[]).map(rowToConfig)
  }

  /**
   * Set custom config JSON for a skill (upsert).
   */
  setConfig(name: string, configJson: string, workspaceId?: string): void {
    const wsId = workspaceId ?? null
    this._upsert(name, wsId, { config_json: configJson })
  }

  /**
   * Delete a config entry.
   */
  deleteConfig(name: string, workspaceId?: string): void {
    if (workspaceId !== undefined) {
      this.db.prepare(
        'DELETE FROM skill_configs WHERE name = ? AND workspace_id = ?'
      ).run(name, workspaceId)
    } else {
      this.db.prepare(
        'DELETE FROM skill_configs WHERE name = ? AND workspace_id IS NULL'
      ).run(name)
    }
  }

  /**
   * Internal upsert helper.
   * Checks for an existing row (handling NULL workspace_id correctly),
   * then either INSERTs or UPDATEs to avoid duplicate-key errors with NULL.
   */
  private _upsert(
    name: string,
    workspaceId: string | null,
    fields: Partial<{ enabled: number; config_json: string }>
  ): void {
    const existing = workspaceId !== null
      ? this.db.prepare(
          'SELECT id FROM skill_configs WHERE name = ? AND workspace_id = ?'
        ).get(name, workspaceId) as { id: number } | undefined
      : this.db.prepare(
          'SELECT id FROM skill_configs WHERE name = ? AND workspace_id IS NULL'
        ).get(name) as { id: number } | undefined

    if (existing) {
      const setClauses: string[] = ["updated_at = CURRENT_TIMESTAMP"]
      const values: unknown[] = []
      if ('enabled' in fields) {
        setClauses.push('enabled = ?')
        values.push(fields.enabled)
      }
      if ('config_json' in fields) {
        setClauses.push('config_json = ?')
        values.push(fields.config_json)
      }
      values.push(existing.id)
      this.db.prepare(
        `UPDATE skill_configs SET ${setClauses.join(', ')} WHERE id = ?`
      ).run(...values)
    } else {
      const columns: string[] = ['name', 'workspace_id']
      const placeholders: string[] = ['?', '?']
      const values: unknown[] = [name, workspaceId]
      if ('enabled' in fields) {
        columns.push('enabled')
        placeholders.push('?')
        values.push(fields.enabled)
      }
      if ('config_json' in fields) {
        columns.push('config_json')
        placeholders.push('?')
        values.push(fields.config_json)
      }
      this.db.prepare(
        `INSERT INTO skill_configs (${columns.join(', ')}) VALUES (${placeholders.join(', ')})`
      ).run(...values)
    }
  }
}
