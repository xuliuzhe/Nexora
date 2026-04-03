/**
 * Agent Profile 类型定义
 *
 * 定义了 profile.md 的 frontmatter 结构和运行时 AgentProfile 对象。
 */

import type { Script } from '../script/types'

/** profile.md YAML frontmatter 结构 */
export interface AgentProfileFrontmatter {
  name: string
  display_name: string
  avatar?: string
  role: 'director' | 'manager' | 'worker'
  personality?: {
    tone: string
    style: string
    traits: string[]
  }
  llm_provider?: string
  llm_model?: string
  allowed_tools?: string[]
  execution?: 'main' | 'worker'
  max_tool_rounds?: number
  timeout_ms?: number
  is_active?: boolean
}

/** 本地技能引用（从 Agent 目录 skills/ 下加载） */
export interface LocalSkillRef {
  name: string
  description: string
  content: string
  filePath: string
  tags: string[]
}

/** 运行时 Agent Profile 完整对象 */
export interface AgentProfile {
  /** 唯一标识名 (目录名) */
  name: string
  /** 显示名称 */
  displayName: string
  /** 头像 (emoji 或路径) */
  avatar?: string
  /** 角色层级 */
  role: 'director' | 'manager' | 'worker'
  /** 性格配置 */
  personality?: {
    tone: string
    style: string
    traits: string[]
  }
  /** System Prompt (frontmatter 后的 markdown body) */
  systemPrompt: string
  /** LLM 配置 */
  llmProvider?: string
  llmModel?: string
  /** 允许的工具列表 */
  allowedTools: string[]
  /** 执行模式 */
  execution: 'main' | 'worker'
  /** 最大工具轮次 */
  maxToolRounds: number
  /** 超时时间 (ms) */
  timeoutMs: number
  /** 是否激活 */
  isActive: boolean
  /** profile.md 文件绝对路径 */
  filePath: string
  /** Agent 目录绝对路径 */
  dirPath: string
  /** 上级 Agent name */
  superiorName?: string
  /** 下属 Agent name 列表 */
  subordinateNames: string[]
  /** 本地技能列表 */
  localSkills: LocalSkillRef[]
  /** 本地脚本列表 (新增) */
  scripts: Script[]
  /** 目录深度 (从根 agents/ 算起, 0=director, 1=manager, 2+=worker) */
  depth: number
}

/** 同步结果 */
export interface ProfileSyncResult {
  created: number
  updated: number
  localSkillsSynced: number
  errors: string[]
}

/** 目录状态 */
export interface ProfileDirectoryStatus {
  initialized: boolean
  rootPath: string
  agentCount: number
  errors: string[]
}
