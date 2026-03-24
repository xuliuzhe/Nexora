import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import fs from 'fs'
import path from 'path'
import os from 'os'
import { SkillLoader } from '../../../src/main/skill/SkillLoader'
import type { Skill } from '../../../src/main/skill/SkillTypes'

// Helper to create a temp skills directory structure
function createTempSkillsDir(): string {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'nexora-skill-test-'))
  fs.mkdirSync(path.join(tmpDir, 'builtin'), { recursive: true })
  fs.mkdirSync(path.join(tmpDir, 'custom'), { recursive: true })
  return tmpDir
}

// Helper to create a skill directory with SKILL.md
function createSkillDir(
  baseDir: string,
  category: 'builtin' | 'custom',
  dirName: string,
  content: string
): string {
  const skillDir = path.join(baseDir, category, dirName)
  fs.mkdirSync(skillDir, { recursive: true })
  fs.writeFileSync(path.join(skillDir, 'SKILL.md'), content, 'utf-8')
  return skillDir
}

const BASIC_SKILL_MD = `---
name: Research & Analysis
description: Provides research and web search capabilities
version: 1.0.0
author: nexora
allowed-tools:
  - HttpRequest
  - FileOperation
allowed-agents:
  - research_mgr
  - search_agent
tags: [research, analysis]
---
# Research & Analysis Skill

This skill provides research and analysis capabilities.

## Usage

Use this skill for web searches and document analysis.
`

const MINIMAL_SKILL_MD = `---
name: Simple Skill
description: A minimal skill with no optional fields
---
Minimal content.
`

const CODING_SKILL_MD = `---
name: Code Execution
description: Execute code snippets in various languages
version: 2.0.0
allowed-tools:
  - RunCommand
allowed-agents:
  - coding_agent
tags: [coding, execution]
---
# Code Execution Skill

Runs code snippets.
`

const MULTI_AGENT_SKILL_MD = `---
name: Multi-Agent Skill
description: A skill for multiple agents
version: 1.0.0
allowed-tools: [HttpRequest, RunCommand]
allowed-agents: [agent_a, agent_b, agent_c]
tags: [multi, shared]
---
Multi-agent content.
`

describe('SkillLoader', () => {
  let tmpDir: string

  beforeEach(() => {
    tmpDir = createTempSkillsDir()
  })

  afterEach(() => {
    fs.rmSync(tmpDir, { recursive: true, force: true })
  })

  describe('parseSkillFile', () => {
    it('should parse a basic SKILL.md file', () => {
      const skillDir = createSkillDir(tmpDir, 'builtin', 'research', BASIC_SKILL_MD)
      const skillFile = path.join(skillDir, 'SKILL.md')
      const loader = new SkillLoader(tmpDir)

      const skill = loader.parseSkillFile(skillFile, 'builtin')

      expect(skill.name).toBe('Research & Analysis')
      expect(skill.description).toBe('Provides research and web search capabilities')
      expect(skill.version).toBe('1.0.0')
      expect(skill.author).toBe('nexora')
      expect(skill.allowedTools).toEqual(['HttpRequest', 'FileOperation'])
      expect(skill.allowedAgents).toEqual(['research_mgr', 'search_agent'])
      expect(skill.tags).toEqual(['research', 'analysis'])
      expect(skill.category).toBe('builtin')
      expect(skill.skillDir).toBe(skillDir)
      expect(skill.skillFile).toBe(skillFile)
      expect(skill.enabled).toBe(true) // builtin defaults to true
    })

    it('should parse minimal SKILL.md with defaults', () => {
      const skillDir = createSkillDir(tmpDir, 'custom', 'simple', MINIMAL_SKILL_MD)
      const skillFile = path.join(skillDir, 'SKILL.md')
      const loader = new SkillLoader(tmpDir)

      const skill = loader.parseSkillFile(skillFile, 'custom')

      expect(skill.name).toBe('Simple Skill')
      expect(skill.description).toBe('A minimal skill with no optional fields')
      expect(skill.version).toBe('1.0.0') // default version
      expect(skill.author).toBeUndefined()
      expect(skill.allowedTools).toEqual([])
      expect(skill.allowedAgents).toEqual([])
      expect(skill.tags).toEqual([])
      expect(skill.category).toBe('custom')
      expect(skill.enabled).toBe(false) // custom defaults to false
    })

    it('should extract markdown content after frontmatter', () => {
      const skillDir = createSkillDir(tmpDir, 'builtin', 'research', BASIC_SKILL_MD)
      const skillFile = path.join(skillDir, 'SKILL.md')
      const loader = new SkillLoader(tmpDir)

      const skill = loader.parseSkillFile(skillFile, 'builtin')

      expect(skill.content).toContain('# Research & Analysis Skill')
      expect(skill.content).toContain('This skill provides research and analysis capabilities.')
      expect(skill.content).not.toContain('---')
    })

    it('should parse inline array format for allowed-tools and allowed-agents', () => {
      const skillDir = createSkillDir(tmpDir, 'builtin', 'multi', MULTI_AGENT_SKILL_MD)
      const skillFile = path.join(skillDir, 'SKILL.md')
      const loader = new SkillLoader(tmpDir)

      const skill = loader.parseSkillFile(skillFile, 'builtin')

      expect(skill.allowedTools).toEqual(['HttpRequest', 'RunCommand'])
      expect(skill.allowedAgents).toEqual(['agent_a', 'agent_b', 'agent_c'])
      expect(skill.tags).toEqual(['multi', 'shared'])
    })

    it('should throw error for file without proper frontmatter', () => {
      const skillDir = path.join(tmpDir, 'builtin', 'bad')
      fs.mkdirSync(skillDir, { recursive: true })
      const skillFile = path.join(skillDir, 'SKILL.md')
      fs.writeFileSync(skillFile, '# No frontmatter here\nJust content.', 'utf-8')

      const loader = new SkillLoader(tmpDir)
      expect(() => loader.parseSkillFile(skillFile, 'builtin')).toThrow()
    })

    it('should throw error for frontmatter missing required name', () => {
      const content = `---
description: Missing name field
---
Content.
`
      const skillDir = createSkillDir(tmpDir, 'builtin', 'noname', content)
      const skillFile = path.join(skillDir, 'SKILL.md')

      const loader = new SkillLoader(tmpDir)
      expect(() => loader.parseSkillFile(skillFile, 'builtin')).toThrow()
    })

    it('should throw error for frontmatter missing required description', () => {
      const content = `---
name: No Description
---
Content.
`
      const skillDir = createSkillDir(tmpDir, 'builtin', 'nodesc', content)
      const skillFile = path.join(skillDir, 'SKILL.md')

      const loader = new SkillLoader(tmpDir)
      expect(() => loader.parseSkillFile(skillFile, 'builtin')).toThrow()
    })
  })

  describe('loadAll', () => {
    it('should load builtin and custom skills', () => {
      createSkillDir(tmpDir, 'builtin', 'research', BASIC_SKILL_MD)
      createSkillDir(tmpDir, 'builtin', 'coding', CODING_SKILL_MD)
      createSkillDir(tmpDir, 'custom', 'simple', MINIMAL_SKILL_MD)

      const loader = new SkillLoader(tmpDir)
      const skills = loader.loadAll()

      expect(skills).toHaveLength(3)
      const names = skills.map(s => s.name)
      expect(names).toContain('Research & Analysis')
      expect(names).toContain('Code Execution')
      expect(names).toContain('Simple Skill')
    })

    it('should set correct enabled defaults by category', () => {
      createSkillDir(tmpDir, 'builtin', 'research', BASIC_SKILL_MD)
      createSkillDir(tmpDir, 'custom', 'simple', MINIMAL_SKILL_MD)

      const loader = new SkillLoader(tmpDir)
      const skills = loader.loadAll()

      const builtin = skills.find(s => s.category === 'builtin')
      const custom = skills.find(s => s.category === 'custom')

      expect(builtin?.enabled).toBe(true)
      expect(custom?.enabled).toBe(false)
    })

    it('should return empty array if skills directories are empty', () => {
      const loader = new SkillLoader(tmpDir)
      const skills = loader.loadAll()
      expect(skills).toHaveLength(0)
    })

    it('should skip directories without SKILL.md', () => {
      // Create a dir with no SKILL.md
      fs.mkdirSync(path.join(tmpDir, 'builtin', 'empty-dir'), { recursive: true })
      // Create a valid skill
      createSkillDir(tmpDir, 'builtin', 'coding', CODING_SKILL_MD)

      const loader = new SkillLoader(tmpDir)
      const skills = loader.loadAll()

      expect(skills).toHaveLength(1)
      expect(skills[0].name).toBe('Code Execution')
    })

    it('should ignore non-directory entries in skills directory', () => {
      // Create a file (not dir) in builtin
      fs.writeFileSync(path.join(tmpDir, 'builtin', 'some-file.md'), 'content')
      createSkillDir(tmpDir, 'builtin', 'research', BASIC_SKILL_MD)

      const loader = new SkillLoader(tmpDir)
      const skills = loader.loadAll()

      expect(skills).toHaveLength(1)
    })

    it('should work even if builtin or custom subdirectory does not exist', () => {
      // Remove the custom dir entirely
      fs.rmdirSync(path.join(tmpDir, 'custom'))
      createSkillDir(tmpDir, 'builtin', 'research', BASIC_SKILL_MD)

      const loader = new SkillLoader(tmpDir)
      const skills = loader.loadAll()

      expect(skills).toHaveLength(1)
    })
  })

  describe('loadForAgent', () => {
    beforeEach(() => {
      createSkillDir(tmpDir, 'builtin', 'research', BASIC_SKILL_MD)   // allows: research_mgr, search_agent
      createSkillDir(tmpDir, 'builtin', 'coding', CODING_SKILL_MD)     // allows: coding_agent
      createSkillDir(tmpDir, 'custom', 'simple', MINIMAL_SKILL_MD)     // allows: [] (empty)
    })

    it('should return skills allowed for a specific agent', () => {
      const loader = new SkillLoader(tmpDir)
      loader.loadAll()

      const skills = loader.loadForAgent('research_mgr')
      expect(skills).toHaveLength(1)
      expect(skills[0].name).toBe('Research & Analysis')
    })

    it('should return multiple skills if agent is allowed in multiple', () => {
      const multiContent = `---
name: Shared Skill
description: A skill shared between agents
version: 1.0.0
allowed-agents:
  - research_mgr
  - coding_agent
---
Shared content.
`
      createSkillDir(tmpDir, 'builtin', 'shared', multiContent)
      const loader = new SkillLoader(tmpDir)
      loader.loadAll()

      const skills = loader.loadForAgent('research_mgr')
      const names = skills.map(s => s.name)
      expect(names).toContain('Research & Analysis')
      expect(names).toContain('Shared Skill')
      expect(names).not.toContain('Code Execution')
    })

    it('should return empty array for unknown agent', () => {
      const loader = new SkillLoader(tmpDir)
      loader.loadAll()

      const skills = loader.loadForAgent('unknown_agent')
      expect(skills).toHaveLength(0)
    })

    it('should return empty array if loadAll not called yet', () => {
      const loader = new SkillLoader(tmpDir)
      const skills = loader.loadForAgent('research_mgr')
      expect(skills).toHaveLength(0)
    })
  })

  describe('getEnabled', () => {
    it('should return only enabled skills', () => {
      createSkillDir(tmpDir, 'builtin', 'research', BASIC_SKILL_MD)
      createSkillDir(tmpDir, 'custom', 'simple', MINIMAL_SKILL_MD)

      const loader = new SkillLoader(tmpDir)
      loader.loadAll()

      const enabled = loader.getEnabled()
      expect(enabled).toHaveLength(1)
      expect(enabled[0].name).toBe('Research & Analysis')
    })

    it('should reflect setEnabled changes', () => {
      createSkillDir(tmpDir, 'builtin', 'research', BASIC_SKILL_MD)
      createSkillDir(tmpDir, 'custom', 'simple', MINIMAL_SKILL_MD)

      const loader = new SkillLoader(tmpDir)
      loader.loadAll()

      // Enable the custom skill
      loader.setEnabled('Simple Skill', true)
      // Disable the builtin skill
      loader.setEnabled('Research & Analysis', false)

      const enabled = loader.getEnabled()
      expect(enabled).toHaveLength(1)
      expect(enabled[0].name).toBe('Simple Skill')
    })
  })

  describe('setEnabled', () => {
    it('should update enabled state of a skill', () => {
      createSkillDir(tmpDir, 'builtin', 'research', BASIC_SKILL_MD)
      const loader = new SkillLoader(tmpDir)
      loader.loadAll()

      loader.setEnabled('Research & Analysis', false)
      const skills = loader.getAll()
      const skill = skills.find(s => s.name === 'Research & Analysis')
      expect(skill?.enabled).toBe(false)
    })

    it('should silently ignore unknown skill names', () => {
      const loader = new SkillLoader(tmpDir)
      loader.loadAll()
      // Should not throw
      expect(() => loader.setEnabled('NonExistent Skill', true)).not.toThrow()
    })
  })

  describe('getAll', () => {
    it('should return all loaded skills', () => {
      createSkillDir(tmpDir, 'builtin', 'research', BASIC_SKILL_MD)
      createSkillDir(tmpDir, 'builtin', 'coding', CODING_SKILL_MD)

      const loader = new SkillLoader(tmpDir)
      loader.loadAll()

      const all = loader.getAll()
      expect(all).toHaveLength(2)
    })

    it('should return empty array before loadAll', () => {
      const loader = new SkillLoader(tmpDir)
      expect(loader.getAll()).toHaveLength(0)
    })
  })
})
