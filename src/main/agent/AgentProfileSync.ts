/**
 * AgentProfileSync — 将文件系统 AgentProfile 同步到数据库
 *
 * 单向同步：文件 → DB。按 name 匹配，存在则 update，不存在则 create。
 */

import type { AgentProfile, ProfileSyncResult } from './AgentProfileTypes'
import { createChildLogger } from '../logger'

const log = createChildLogger('agent-profile-sync')

interface AgentRepoLike {
  getByName(name: string, workspaceId?: string): any
  create(data: any): any
  update(id: string, data: any): void
}

interface SkillRepoLike {
  getByNameAndWorkspace(name: string, workspaceId?: string): any
  create(data: any): any
  updateContent(id: string, content: string, changeNote?: string): void
}

interface AgentSkillRepoLike {
  bind(agentId: string, skillId: string, priority?: number): void
  listByAgent(agentId: string): any[]
}

export class AgentProfileSync {
  private agentRepo: AgentRepoLike
  private skillRepo: SkillRepoLike
  private agentSkillRepo: AgentSkillRepoLike

  constructor(
    agentRepo: AgentRepoLike,
    skillRepo: SkillRepoLike,
    agentSkillRepo: AgentSkillRepoLike,
  ) {
    this.agentRepo = agentRepo
    this.skillRepo = skillRepo
    this.agentSkillRepo = agentSkillRepo
  }

  /**
   * 将所有 AgentProfile 同步到数据库。
   */
  syncAll(profiles: AgentProfile[]): ProfileSyncResult {
    const result: ProfileSyncResult = {
      created: 0,
      updated: 0,
      localSkillsSynced: 0,
      errors: [],
    }

    for (const profile of profiles) {
      try {
        this.syncOne(profile, result)
      } catch (err: any) {
        const msg = `Failed to sync agent "${profile.name}": ${err.message}`
        log.warn(msg)
        result.errors.push(msg)
      }
    }

    log.info(
      { created: result.created, updated: result.updated, skills: result.localSkillsSynced },
      'Agent profile sync completed',
    )
    return result
  }

  private syncOne(profile: AgentProfile, result: ProfileSyncResult): void {
    const existing = this.agentRepo.getByName(profile.name)

    const agentData = {
      displayName: profile.displayName,
      avatar: profile.avatar || null,
      description: profile.systemPrompt.slice(0, 200),
      systemPrompt: profile.systemPrompt,
      role: profile.role,
      llmProvider: profile.llmProvider || null,
      llmModel: profile.llmModel || null,
      allowedTools: JSON.stringify(profile.allowedTools),
      execution: profile.execution,
      maxToolRounds: profile.maxToolRounds,
      timeoutMs: profile.timeoutMs,
      isActive: profile.isActive ? 1 : 0,
      personalityJson: profile.personality ? JSON.stringify(profile.personality) : null,
      source: 'file' as const,
      filePath: profile.filePath,
      superiorName: profile.superiorName || null,
    }

    let agentId: string

    if (existing) {
      agentId = existing.id
      this.agentRepo.update(agentId, agentData)
      result.updated++
    } else {
      const row = this.agentRepo.create({
        name: profile.name,
        ...agentData,
      })
      agentId = row.id
      result.created++
    }

    // 同步本地技能
    for (const skill of profile.localSkills) {
      try {
        this.syncLocalSkill(agentId, skill, profile.name)
        result.localSkillsSynced++
      } catch (err: any) {
        result.errors.push(`Failed to sync skill "${skill.name}" for agent "${profile.name}": ${err.message}`)
      }
    }
  }

  private syncLocalSkill(
    agentId: string,
    skill: { name: string; description: string; content: string; filePath: string; tags: string[] },
    agentName: string,
  ): void {
    // 技能名加上 agent 前缀避免冲突
    const skillName = `${agentName}/${skill.name}`

    const existing = this.skillRepo.getByNameAndWorkspace(skillName)

    let skillId: string

    if (existing) {
      skillId = existing.id
      if (existing.content !== skill.content) {
        this.skillRepo.updateContent(skillId, skill.content, 'Agent profile file sync')
      }
    } else {
      const row = this.skillRepo.create({
        name: skillName,
        displayName: skill.name,
        description: skill.description,
        content: skill.content,
        source: 'agent_local',
        filePath: skill.filePath,
        tags: JSON.stringify(skill.tags),
        allowedTools: '[]',
        allowedAgents: JSON.stringify([agentName]),
      })
      skillId = row.id
    }

    // 确保 agent-skill 绑定存在
    const bindings = this.agentSkillRepo.listByAgent(agentId)
    const alreadyBound = bindings.some((b: any) => b.skill_id === skillId)
    if (!alreadyBound) {
      this.agentSkillRepo.bind(agentId, skillId)
    }
  }
}
