/**
 * AgentProfileWriter — UI 编辑后将配置回写到 profile.md 文件
 *
 * 安全措施：写入前创建 .bak 备份，使用临时文件 + rename 实现原子写入。
 */

import fs from 'fs'
import path from 'path'
import { serializeFrontmatterFile } from '../util/frontmatter'
import type { AgentProfile, LocalSkillRef } from './AgentProfileTypes'
import { createChildLogger } from '../logger'

const log = createChildLogger('agent-profile-writer')

export class AgentProfileWriter {
  /**
   * 将 AgentProfile 写回 profile.md 文件。
   */
  writeProfile(profile: AgentProfile): void {
    const fm: Record<string, unknown> = {
      name: profile.name,
      display_name: profile.displayName,
    }

    if (profile.avatar) fm.avatar = profile.avatar
    fm.role = profile.role
    if (profile.personality) fm.personality = profile.personality
    if (profile.llmProvider) fm.llm_provider = profile.llmProvider
    if (profile.llmModel) fm.llm_model = profile.llmModel
    if (profile.allowedTools.length > 0) fm.allowed_tools = profile.allowedTools
    if (profile.execution !== 'main') fm.execution = profile.execution
    if (profile.maxToolRounds !== 20) fm.max_tool_rounds = profile.maxToolRounds
    if (profile.timeoutMs !== 300000) fm.timeout_ms = profile.timeoutMs
    fm.is_active = profile.isActive

    const content = serializeFrontmatterFile(fm, profile.systemPrompt)
    this.atomicWrite(profile.filePath, content)

    log.info('Wrote profile: %s', profile.filePath)
  }

  /**
   * 将技能写入 Agent 目录的 skills/ 子目录。
   */
  writeSkill(agentDir: string, skill: LocalSkillRef): void {
    const skillsDir = path.join(agentDir, 'skills')
    fs.mkdirSync(skillsDir, { recursive: true })

    const fm: Record<string, unknown> = {
      name: skill.name,
      description: skill.description,
    }
    if (skill.tags.length > 0) fm.tags = skill.tags

    const content = serializeFrontmatterFile(fm, skill.content)
    const safeFileName = skill.name.replace(/[/\\:*?"<>|]/g, '_')
    const filePath = path.join(skillsDir, `${safeFileName}.md`)
    this.atomicWrite(filePath, content)

    log.info('Wrote skill: %s', filePath)
  }

  /**
   * 从 DB AgentRow 导出到文件。
   */
  exportAgentToFile(agentRow: any, skills: Array<{ display_name: string; name: string; description: string; content: string; tags: string }>, targetDir: string): void {
    fs.mkdirSync(targetDir, { recursive: true })
    fs.mkdirSync(path.join(targetDir, 'skills'), { recursive: true })

    let personality: any = undefined
    try {
      if (agentRow.personality_json) personality = JSON.parse(agentRow.personality_json)
    } catch { /* ignore */ }

    let allowedTools: string[] = []
    try { allowedTools = JSON.parse(agentRow.allowed_tools || '[]') } catch { /* ignore */ }

    const fm: Record<string, unknown> = {
      name: agentRow.name,
      display_name: agentRow.display_name,
    }
    if (agentRow.avatar) fm.avatar = agentRow.avatar
    fm.role = agentRow.role || 'worker'
    if (personality) fm.personality = personality
    if (agentRow.llm_provider) fm.llm_provider = agentRow.llm_provider
    if (agentRow.llm_model) fm.llm_model = agentRow.llm_model
    if (allowedTools.length > 0) fm.allowed_tools = allowedTools
    fm.is_active = agentRow.is_active === 1

    const content = serializeFrontmatterFile(fm, agentRow.system_prompt || '')
    this.atomicWrite(path.join(targetDir, 'profile.md'), content)

    for (const skill of skills) {
      const skillFm: Record<string, unknown> = {
        name: skill.display_name || skill.name,
        description: skill.description || '',
      }
      let tags: string[] = []
      try { tags = JSON.parse(skill.tags || '[]') } catch { /* ignore */ }
      if (tags.length > 0) skillFm.tags = tags

      const skillContent = serializeFrontmatterFile(skillFm, skill.content || '')
      const safeFileName = (skill.display_name || skill.name).replace(/[/\\:*?"<>|]/g, '_')
      this.atomicWrite(path.join(targetDir, 'skills', `${safeFileName}.md`), skillContent)
    }

    log.info('Exported agent to: %s', targetDir)
  }

  /**
   * 原子写入：先写入临时文件，再 rename。写入前备份原文件。
   */
  private atomicWrite(filePath: string, content: string): void {
    const dir = path.dirname(filePath)
    fs.mkdirSync(dir, { recursive: true })

    // 备份已有文件
    if (fs.existsSync(filePath)) {
      const bakPath = filePath + '.bak'
      try {
        fs.copyFileSync(filePath, bakPath)
      } catch (err: any) {
        log.warn('Failed to create backup for %s: %s', filePath, err.message)
      }
    }

    // 写入临时文件
    const tmpPath = filePath + '.tmp'
    fs.writeFileSync(tmpPath, content, 'utf-8')

    // rename (原子操作)
    fs.renameSync(tmpPath, filePath)
  }
}
