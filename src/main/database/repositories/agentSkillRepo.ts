import type Database from 'better-sqlite3'

export interface AgentSkillRow {
  agent_id: string
  skill_id: string
  priority: number
}

export function createAgentSkillRepo(db: Database.Database) {
  return {
    bind(agentId: string, skillId: string, priority: number = 0): void {
      db.prepare(`
        INSERT OR REPLACE INTO agent_skills (agent_id, skill_id, priority)
        VALUES (?, ?, ?)
      `).run(agentId, skillId, priority)
    },

    unbind(agentId: string, skillId: string): void {
      db.prepare('DELETE FROM agent_skills WHERE agent_id = ? AND skill_id = ?').run(agentId, skillId)
    },

    listByAgent(agentId: string): AgentSkillRow[] {
      return db.prepare('SELECT * FROM agent_skills WHERE agent_id = ? ORDER BY priority')
        .all(agentId) as AgentSkillRow[]
    },

    listBySkill(skillId: string): AgentSkillRow[] {
      return db.prepare('SELECT * FROM agent_skills WHERE skill_id = ?')
        .all(skillId) as AgentSkillRow[]
    },
  }
}
