export interface Skill {
  name: string
  description: string
  version: string
  author?: string
  allowedTools: string[]
  allowedAgents: string[]   // which agents can use this skill
  tags: string[]
  content: string           // Markdown body (after frontmatter)
  skillDir: string          // absolute path to skill directory
  skillFile: string         // absolute path to SKILL.md
  category: 'builtin' | 'custom'
  enabled: boolean          // from SkillRepository, default true for builtin
}

export interface SkillFrontmatter {
  name: string
  description: string
  version?: string
  author?: string
  'allowed-tools'?: string[]
  'allowed-agents'?: string[]
  tags?: string[]
}
