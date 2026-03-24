import type Database from 'better-sqlite3'
import { randomUUID } from 'crypto'

export interface SkillVersionRow {
  id: string
  skill_id: string
  version: number
  content: string
  change_note: string | null
  created_by: string | null
  created_at: number
}

export function createSkillVersionRepo(db: Database.Database) {
  return {
    create(
      skillId: string,
      version: number,
      content: string,
      changeNote?: string,
      createdBy?: string,
    ): SkillVersionRow {
      const id = randomUUID()
      db.prepare(`
        INSERT INTO skill_versions (id, skill_id, version, content, change_note, created_by)
        VALUES (?, ?, ?, ?, ?, ?)
      `).run(id, skillId, version, content, changeNote ?? null, createdBy ?? null)
      const row = db.prepare('SELECT * FROM skill_versions WHERE id = ?').get(id) as SkillVersionRow | undefined
      if (!row) throw new Error(`Insert succeeded but version row ${id} not found`)
      return row
    },

    listBySkill(skillId: string): SkillVersionRow[] {
      return db.prepare('SELECT * FROM skill_versions WHERE skill_id = ? ORDER BY version DESC')
        .all(skillId) as SkillVersionRow[]
    },

    getVersion(skillId: string, version: number): SkillVersionRow | undefined {
      return db.prepare('SELECT * FROM skill_versions WHERE skill_id = ? AND version = ?')
        .get(skillId, version) as SkillVersionRow | undefined
    },
  }
}
