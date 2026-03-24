/**
 * AgentProfileLoader — 从文件系统递归加载 Agent Profile
 *
 * 扫描 {rootPath}/agents/ 目录，每个含 profile.md 的子目录解析为一个 AgentProfile。
 * 通过 subordinates/ 子目录表达层级关系。
 */

import fs from 'fs'
import path from 'path'
import { parseFrontmatterFile } from '../util/frontmatter'
import type {
  AgentProfile,
  AgentProfileFrontmatter,
  LocalSkillRef,
} from './AgentProfileTypes'
import { createChildLogger } from '../logger'

const log = createChildLogger('agent-profile-loader')

export class AgentProfileLoader {
  private profiles: AgentProfile[] = []
  private errors: string[] = []
  private rootPath: string

  constructor(rootPath: string) {
    this.rootPath = rootPath
  }

  /**
   * 扫描根目录下的 agents/ 递归加载所有 profile。
   */
  loadAll(): AgentProfile[] {
    this.profiles = []
    this.errors = []

    const agentsDir = path.join(this.rootPath, 'agents')
    if (!fs.existsSync(agentsDir)) {
      log.warn('Agents directory not found: %s', agentsDir)
      return this.profiles
    }

    this.scanDirectory(agentsDir, undefined, 0)
    log.info({ count: this.profiles.length, errors: this.errors.length }, 'Agent profiles loaded')
    return this.profiles
  }

  getAll(): AgentProfile[] {
    return this.profiles
  }

  getByName(name: string): AgentProfile | undefined {
    return this.profiles.find(p => p.name === name)
  }

  getErrors(): string[] {
    return this.errors
  }

  /**
   * 递归扫描目录，加载 profile.md 和 skills/，
   * 然后进入 subordinates/ 递归。
   */
  private scanDirectory(dirPath: string, superiorName: string | undefined, depth: number): void {
    let entries: fs.Dirent[]
    try {
      entries = fs.readdirSync(dirPath, { withFileTypes: true })
    } catch (err: any) {
      this.errors.push(`Cannot read directory ${dirPath}: ${err.message}`)
      return
    }

    for (const entry of entries) {
      if (!entry.isDirectory()) continue

      const agentDir = path.join(dirPath, entry.name)
      const profileFile = path.join(agentDir, 'profile.md')

      if (!fs.existsSync(profileFile)) {
        // 不含 profile.md 的目录跳过
        continue
      }

      try {
        const profile = this.loadProfile(agentDir, profileFile, entry.name, superiorName, depth)
        this.profiles.push(profile)

        // 递归扫描 subordinates/
        const subsDir = path.join(agentDir, 'subordinates')
        if (fs.existsSync(subsDir)) {
          this.scanDirectory(subsDir, profile.name, depth + 1)
        }
      } catch (err: any) {
        const msg = `Failed to load profile ${profileFile}: ${err.message}`
        log.warn(msg)
        this.errors.push(msg)
      }
    }
  }

  /**
   * 加载单个 Agent Profile。
   */
  private loadProfile(
    agentDir: string,
    profileFile: string,
    dirName: string,
    superiorName: string | undefined,
    depth: number,
  ): AgentProfile {
    const raw = fs.readFileSync(profileFile, 'utf-8')
    const { frontmatter: fm, content } = parseFrontmatterFile<AgentProfileFrontmatter>(raw)

    if (!fm.name) {
      throw new Error('profile.md is missing required field: name')
    }

    // 自动推导 role: depth 0=director, 1=manager, 2+=worker
    const inferredRole = depth === 0 ? 'director' : depth === 1 ? 'manager' : 'worker'

    // 加载本地技能
    const localSkills = this.loadLocalSkills(agentDir)

    // 收集下属名（从 subordinates/ 目录名）
    const subordinateNames = this.collectSubordinateNames(agentDir)

    return {
      name: fm.name,
      displayName: fm.display_name || dirName,
      avatar: fm.avatar,
      role: fm.role || inferredRole,
      personality: fm.personality,
      systemPrompt: content.trim(),
      llmProvider: fm.llm_provider,
      llmModel: fm.llm_model,
      allowedTools: fm.allowed_tools ?? [],
      execution: fm.execution ?? 'main',
      maxToolRounds: fm.max_tool_rounds ?? 20,
      timeoutMs: fm.timeout_ms ?? 300000,
      isActive: fm.is_active !== false,
      filePath: profileFile,
      dirPath: agentDir,
      superiorName,
      subordinateNames,
      localSkills,
      depth,
    }
  }

  /**
   * 从 Agent 目录的 skills/ 子目录加载技能 .md 文件。
   */
  private loadLocalSkills(agentDir: string): LocalSkillRef[] {
    const skillsDir = path.join(agentDir, 'skills')
    if (!fs.existsSync(skillsDir)) return []

    const skills: LocalSkillRef[] = []
    let entries: fs.Dirent[]

    try {
      entries = fs.readdirSync(skillsDir, { withFileTypes: true })
    } catch {
      return []
    }

    for (const entry of entries) {
      if (!entry.isFile() || !entry.name.endsWith('.md')) continue

      const skillFile = path.join(skillsDir, entry.name)
      try {
        const raw = fs.readFileSync(skillFile, 'utf-8')
        const { frontmatter: fm, content } = parseFrontmatterFile<{
          name?: string
          description?: string
          tags?: string[]
        }>(raw)

        skills.push({
          name: fm.name || path.basename(entry.name, '.md'),
          description: fm.description || '',
          content: content.trim(),
          filePath: skillFile,
          tags: fm.tags ?? [],
        })
      } catch (err: any) {
        const msg = `Failed to load skill ${skillFile}: ${err.message}`
        log.warn(msg)
        this.errors.push(msg)
      }
    }

    return skills
  }

  /**
   * 收集 subordinates/ 下的直接子目录名。
   */
  private collectSubordinateNames(agentDir: string): string[] {
    const subsDir = path.join(agentDir, 'subordinates')
    if (!fs.existsSync(subsDir)) return []

    try {
      return fs.readdirSync(subsDir, { withFileTypes: true })
        .filter(e => e.isDirectory())
        .filter(e => fs.existsSync(path.join(subsDir, e.name, 'profile.md')))
        .map(e => {
          // 从 profile.md 读取 name 字段
          try {
            const raw = fs.readFileSync(path.join(subsDir, e.name, 'profile.md'), 'utf-8')
            const { frontmatter: fm } = parseFrontmatterFile<{ name?: string }>(raw)
            return fm.name || e.name
          } catch {
            return e.name
          }
        })
    } catch {
      return []
    }
  }
}
