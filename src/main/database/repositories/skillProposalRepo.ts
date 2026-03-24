import type Database from 'better-sqlite3'
import { randomUUID } from 'crypto'

export interface SkillProposalRow {
  id: string
  skill_id: string
  proposed_by: string
  current_content: string
  proposed_content: string
  change_summary: string | null
  status: string
  reviewed_by: string | null
  reviewed_at: number | null
  created_at: number
}

export function createSkillProposalRepo(db: Database.Database) {
  return {
    create(data: {
      skillId: string
      proposedBy: string
      currentContent: string
      proposedContent: string
      changeSummary?: string
    }): SkillProposalRow {
      const id = randomUUID()
      db.prepare(`
        INSERT INTO skill_update_proposals (id, skill_id, proposed_by, current_content, proposed_content, change_summary)
        VALUES (?, ?, ?, ?, ?, ?)
      `).run(
        id,
        data.skillId,
        data.proposedBy,
        data.currentContent,
        data.proposedContent,
        data.changeSummary ?? null,
      )
      const row = this.getById(id)
      if (!row) throw new Error(`Insert succeeded but proposal row ${id} not found`)
      return row
    },

    getById(id: string): SkillProposalRow | undefined {
      return db.prepare('SELECT * FROM skill_update_proposals WHERE id = ?')
        .get(id) as SkillProposalRow | undefined
    },

    listPending(): SkillProposalRow[] {
      return db.prepare(`
        SELECT * FROM skill_update_proposals
        WHERE status = 'pending'
        ORDER BY created_at DESC
      `).all() as SkillProposalRow[]
    },

    listBySkill(skillId: string): SkillProposalRow[] {
      return db.prepare(`
        SELECT * FROM skill_update_proposals
        WHERE skill_id = ?
        ORDER BY created_at DESC
      `).all(skillId) as SkillProposalRow[]
    },

    review(id: string, status: string, reviewedBy: string): void {
      db.prepare(`
        UPDATE skill_update_proposals
        SET status = ?, reviewed_by = ?, reviewed_at = unixepoch()
        WHERE id = ?
      `).run(status, reviewedBy, id)
    },

    countPending(): number {
      const result = db.prepare(`
        SELECT COUNT(*) AS count FROM skill_update_proposals WHERE status = 'pending'
      `).get() as { count: number }
      return result.count
    },
  }
}
