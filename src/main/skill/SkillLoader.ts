import fs from 'fs'
import path from 'path'
import type { Skill, SkillFrontmatter } from './SkillTypes'

export class SkillLoader {
  private skills: Skill[] = []
  private skillsPath: string

  constructor(skillsPath: string) {
    this.skillsPath = skillsPath
  }

  /**
   * Scan builtin/ and custom/ subdirectories, find SKILL.md files, parse them.
   */
  loadAll(): Skill[] {
    this.skills = []

    for (const category of ['builtin', 'custom'] as const) {
      const categoryDir = path.join(this.skillsPath, category)
      if (!fs.existsSync(categoryDir)) {
        continue
      }

      const entries = fs.readdirSync(categoryDir, { withFileTypes: true })
      for (const entry of entries) {
        if (!entry.isDirectory()) {
          continue
        }

        const skillFile = path.join(categoryDir, entry.name, 'SKILL.md')
        if (!fs.existsSync(skillFile)) {
          continue
        }

        try {
          const skill = this.parseSkillFile(skillFile, category)
          this.skills.push(skill)
        } catch {
          // Skip invalid skill files silently
        }
      }
    }

    return this.skills
  }

  /**
   * Return skills filtered by agent name (check allowedAgents).
   */
  loadForAgent(agentName: string): Skill[] {
    return this.skills.filter(s => s.allowedAgents.includes(agentName))
  }

  /**
   * Return only enabled skills.
   */
  getEnabled(): Skill[] {
    return this.skills.filter(s => s.enabled)
  }

  /**
   * Parse a single SKILL.md file.
   */
  parseSkillFile(filePath: string, category: 'builtin' | 'custom'): Skill {
    const raw = fs.readFileSync(filePath, 'utf-8')
    const { frontmatter, content } = splitFrontmatter(raw)
    const fm = parseFrontmatter(frontmatter)

    if (!fm.name) {
      throw new Error(`SKILL.md at ${filePath} is missing required field: name`)
    }
    if (!fm.description) {
      throw new Error(`SKILL.md at ${filePath} is missing required field: description`)
    }

    return {
      name: fm.name,
      description: fm.description,
      version: fm.version ?? '1.0.0',
      author: fm.author,
      allowedTools: fm['allowed-tools'] ?? [],
      allowedAgents: fm['allowed-agents'] ?? [],
      tags: fm.tags ?? [],
      content: content.trim(),
      skillDir: path.dirname(filePath),
      skillFile: filePath,
      category,
      enabled: category === 'builtin'
    }
  }

  /**
   * Set enabled state (used by SkillRepository to sync DB state).
   */
  setEnabled(name: string, enabled: boolean): void {
    const skill = this.skills.find(s => s.name === name)
    if (skill) {
      skill.enabled = enabled
    }
  }

  /**
   * Get all loaded skills.
   */
  getAll(): Skill[] {
    return this.skills
  }
}

/**
 * Split raw SKILL.md content into frontmatter text and body content.
 * Expects content to start with --- delimiters.
 */
function splitFrontmatter(raw: string): { frontmatter: string; content: string } {
  const lines = raw.split('\n')

  // Must start with ---
  if (lines[0].trim() !== '---') {
    throw new Error('SKILL.md does not start with YAML frontmatter (expected --- on first line)')
  }

  // Find the closing ---
  let closingIndex = -1
  for (let i = 1; i < lines.length; i++) {
    if (lines[i].trim() === '---') {
      closingIndex = i
      break
    }
  }

  if (closingIndex === -1) {
    throw new Error('SKILL.md frontmatter is not closed (missing closing ---)')
  }

  const frontmatter = lines.slice(1, closingIndex).join('\n')
  const content = lines.slice(closingIndex + 1).join('\n')

  return { frontmatter, content }
}

/**
 * Parse simple YAML frontmatter manually without external libraries.
 * Supports:
 *   - key: value
 *   - key:
 *       - item  (list items under key)
 *   - key: [item1, item2]  (inline arrays)
 */
function parseFrontmatter(text: string): SkillFrontmatter {
  const result: Record<string, unknown> = {}
  const lines = text.split('\n')

  let i = 0
  while (i < lines.length) {
    const line = lines[i]

    // Skip empty lines
    if (line.trim() === '') {
      i++
      continue
    }

    // Key-value line: "key: value" or "key:"
    const kvMatch = line.match(/^([a-zA-Z0-9_-]+)\s*:\s*(.*)$/)
    if (!kvMatch) {
      i++
      continue
    }

    const key = kvMatch[1]
    const valueRaw = kvMatch[2].trim()

    // Inline array: [item1, item2]
    if (valueRaw.startsWith('[') && valueRaw.endsWith(']')) {
      const inner = valueRaw.slice(1, -1)
      result[key] = inner
        .split(',')
        .map(s => s.trim())
        .filter(s => s.length > 0)
      i++
      continue
    }

    // Empty value — check for following list items
    if (valueRaw === '') {
      const items: string[] = []
      i++
      while (i < lines.length) {
        const nextLine = lines[i]
        const listMatch = nextLine.match(/^\s+-\s+(.+)$/)
        if (listMatch) {
          items.push(listMatch[1].trim())
          i++
        } else {
          break
        }
      }

      if (items.length > 0) {
        result[key] = items
      }
      // If no items, key has no value — skip
      continue
    }

    // Simple scalar value
    result[key] = valueRaw
    i++
  }

  return result as unknown as SkillFrontmatter
}
