import { describe, it, expect, beforeEach, vi } from 'vitest'
import { createDatabase } from '../../../src/main/database/connection'
import { runMigrations } from '../../../src/main/database/migrations'
import { createUserRepo } from '../../../src/main/database/repositories/userRepo'
import { createWorkspaceRepo } from '../../../src/main/database/repositories/workspaceRepo'
import { createMemoryRepo } from '../../../src/main/database/repositories/memoryRepo'
import { ShortTermMemory } from '../../../src/main/memory/ShortTermMemory'
import { LongTermMemory } from '../../../src/main/memory/LongTermMemory'
import { AgentMemory } from '../../../src/main/memory/AgentMemory'
import { MemoryRetriever } from '../../../src/main/memory/MemoryRetriever'
import { BaseAgent } from '../../../src/main/agent/BaseAgent'
import { AgentBus } from '../../../src/main/agent/AgentBus'
import type { AgentConfig } from '../../../src/main/agent/types'

function setupDb() {
  const db = createDatabase(':memory:')
  runMigrations(db)
  return db
}

// ─── MemoryRetriever.getFullContext ───────────────────────────────────────────

describe('MemoryRetriever.getFullContext', () => {
  let retriever: MemoryRetriever
  let agentMemory: AgentMemory
  let userId: string
  let workspaceId: string
  const agentName = 'ResearchAgent'

  beforeEach(async () => {
    const db = setupDb()
    const user = createUserRepo(db).create('TestUser', 'tok-1')
    userId = user.id
    const workspace = createWorkspaceRepo(db).create(userId, 'TestWorkspace')
    workspaceId = workspace.id

    const stm = new ShortTermMemory()
    stm.add({ role: 'user', content: 'What is TypeScript?' })
    stm.add({ role: 'assistant', content: 'TypeScript is a typed superset of JavaScript.' })

    const ltm = new LongTermMemory(createMemoryRepo(db))
    await ltm.store({
      userId,
      workspaceId,
      category: 'knowledge',
      content: 'User is a senior TypeScript developer',
      keywords: 'typescript developer',
      importance: 8
    })

    agentMemory = new AgentMemory(db)
    agentMemory.store({
      agentName,
      workspaceId,
      content: 'Always provide code examples when explaining TypeScript',
      category: 'skill',
      confidence: 0.9
    })

    retriever = new MemoryRetriever(stm, ltm, agentMemory)
  })

  it('should return all three layers', async () => {
    const result = await retriever.getFullContext(userId, agentName, 'TypeScript', workspaceId)
    expect(result).toHaveProperty('shortTerm')
    expect(result).toHaveProperty('agentMemory')
    expect(result).toHaveProperty('longTerm')
  })

  it('shortTerm should contain recent messages', async () => {
    const result = await retriever.getFullContext(userId, agentName, 'TypeScript', workspaceId)
    expect(result.shortTerm.length).toBeGreaterThanOrEqual(2)
    expect(result.shortTerm.some(m => m.includes('[user]'))).toBe(true)
    expect(result.shortTerm.some(m => m.includes('[assistant]'))).toBe(true)
  })

  it('agentMemory should contain injected agent memories', async () => {
    const result = await retriever.getFullContext(userId, agentName, 'TypeScript', workspaceId)
    expect(result.agentMemory).toContain('Always provide code examples')
  })

  it('longTerm should contain relevant user facts', async () => {
    const result = await retriever.getFullContext(userId, agentName, 'TypeScript', workspaceId)
    expect(result.longTerm.length).toBeGreaterThanOrEqual(1)
    expect(result.longTerm.some(m => m.includes('senior TypeScript developer'))).toBe(true)
  })

  it('agentMemory should be empty string when no agent memories exist', async () => {
    const result = await retriever.getFullContext(userId, 'UnknownAgent', 'query', workspaceId)
    expect(result.agentMemory).toBe('')
  })

  it('agentMemory should be empty string when AgentMemory not provided', async () => {
    const db = setupDb()
    const user2 = createUserRepo(db).create('U2', 'tok-2')
    const stm = new ShortTermMemory()
    const ltm = new LongTermMemory(createMemoryRepo(db))
    const retrieverNoAgent = new MemoryRetriever(stm, ltm)

    const result = await retrieverNoAgent.getFullContext(user2.id, 'SomeAgent', 'query')
    expect(result.agentMemory).toBe('')
  })

  it('getRelevantContext remains backward compatible', async () => {
    const context = await retriever.getRelevantContext(userId, 'TypeScript', workspaceId)
    expect(Array.isArray(context)).toBe(true)
    expect(context.length).toBeGreaterThanOrEqual(2)
  })
})

// ─── BaseAgent.setMemoryContext ───────────────────────────────────────────────

describe('BaseAgent.setMemoryContext', () => {
  let agent: BaseAgent
  let bus: AgentBus

  beforeEach(() => {
    bus = new AgentBus()
    const config: AgentConfig = {
      name: 'TestAgent',
      description: 'A test agent',
      systemPrompt: 'You are a test agent.',
      capabilities: [],
      tools: []
    }
    agent = new BaseAgent(config, bus)
  })

  it('should not include memory sections when no context is set', () => {
    const prompt = (agent as any).getEnhancedSystemPrompt()
    expect(prompt).not.toContain('工作记忆')
    expect(prompt).not.toContain('关于用户')
  })

  it('should include 工作记忆 section when agentMemory is set', () => {
    agent.setMemoryContext({
      agentMemory: 'Always be concise in responses',
      userMemory: []
    })
    const prompt = (agent as any).getEnhancedSystemPrompt()
    expect(prompt).toContain('--- 工作记忆 ---')
    expect(prompt).toContain('Always be concise in responses')
  })

  it('should include 关于用户 section when userMemory has items', () => {
    agent.setMemoryContext({
      agentMemory: '',
      userMemory: ['User is a TypeScript expert', 'User prefers detailed examples']
    })
    const prompt = (agent as any).getEnhancedSystemPrompt()
    expect(prompt).toContain('--- 关于用户 ---')
    expect(prompt).toContain('User is a TypeScript expert')
    expect(prompt).toContain('User prefers detailed examples')
  })

  it('should include both sections when both are populated', () => {
    agent.setMemoryContext({
      agentMemory: 'Agent memory content',
      userMemory: ['User fact one']
    })
    const prompt = (agent as any).getEnhancedSystemPrompt()
    expect(prompt).toContain('--- 工作记忆 ---')
    expect(prompt).toContain('--- 关于用户 ---')
  })

  it('should not include 工作记忆 section when agentMemory is empty string', () => {
    agent.setMemoryContext({
      agentMemory: '',
      userMemory: []
    })
    const prompt = (agent as any).getEnhancedSystemPrompt()
    expect(prompt).not.toContain('工作记忆')
  })

  it('should not include 关于用户 section when userMemory is empty array', () => {
    agent.setMemoryContext({
      agentMemory: 'some memory',
      userMemory: []
    })
    const prompt = (agent as any).getEnhancedSystemPrompt()
    expect(prompt).not.toContain('关于用户')
  })

  it('should truncate agentMemory exceeding 2000 chars', () => {
    const longText = 'A'.repeat(3000)
    agent.setMemoryContext({ agentMemory: longText, userMemory: [] })
    const prompt = (agent as any).getEnhancedSystemPrompt()
    expect(prompt).not.toContain('A'.repeat(3000))
    expect(prompt).toContain('...')
  })

  it('should truncate userMemory exceeding 2000 chars', () => {
    const longFact = 'B'.repeat(3000)
    agent.setMemoryContext({ agentMemory: '', userMemory: [longFact] })
    const prompt = (agent as any).getEnhancedSystemPrompt()
    expect(prompt).not.toContain('B'.repeat(3000))
    expect(prompt).toContain('...')
  })

  it('should keep skills section before memory sections', () => {
    agent.setSkills([{ name: 'Code Review', content: 'Review code carefully', tags: [] }])
    agent.setMemoryContext({ agentMemory: 'Agent memory', userMemory: ['User fact'] })

    const prompt = (agent as any).getEnhancedSystemPrompt()
    const skillsIdx = prompt.indexOf('以下是你的专业技能')
    const agentMemIdx = prompt.indexOf('工作记忆')
    const userMemIdx = prompt.indexOf('关于用户')

    expect(skillsIdx).toBeLessThan(agentMemIdx)
    expect(agentMemIdx).toBeLessThan(userMemIdx)
  })
})


// ─── BaseAgent.setMemoryContext ───────────────────────────────────────────────

describe('BaseAgent.setMemoryContext', () => {
  let agent: BaseAgent
  let bus: AgentBus

  beforeEach(() => {
    bus = new AgentBus()
    const config: AgentConfig = {
      name: 'TestAgent',
      description: 'A test agent',
      systemPrompt: 'You are a test agent.',
      capabilities: [],
      tools: []
    }
    agent = new BaseAgent(config, bus)
  })

  it('should not include memory sections when no context is set', () => {
    // Access via any to test protected method
    const prompt = (agent as any).getEnhancedSystemPrompt()
    expect(prompt).not.toContain('工作记忆')
    expect(prompt).not.toContain('关于用户')
  })

  it('should include 工作记忆 section when agentMemory is set', () => {
    agent.setMemoryContext({
      agentMemory: 'Always be concise in responses',
      userMemory: []
    })
    const prompt = (agent as any).getEnhancedSystemPrompt()
    expect(prompt).toContain('--- 工作记忆 ---')
    expect(prompt).toContain('Always be concise in responses')
  })

  it('should include 关于用户 section when userMemory has items', () => {
    agent.setMemoryContext({
      agentMemory: '',
      userMemory: ['User is a TypeScript expert', 'User prefers detailed examples']
    })
    const prompt = (agent as any).getEnhancedSystemPrompt()
    expect(prompt).toContain('--- 关于用户 ---')
    expect(prompt).toContain('User is a TypeScript expert')
    expect(prompt).toContain('User prefers detailed examples')
  })

  it('should include both sections when both are populated', () => {
    agent.setMemoryContext({
      agentMemory: 'Agent memory content',
      userMemory: ['User fact one']
    })
    const prompt = (agent as any).getEnhancedSystemPrompt()
    expect(prompt).toContain('--- 工作记忆 ---')
    expect(prompt).toContain('--- 关于用户 ---')
  })

  it('should not include 工作记忆 section when agentMemory is empty string', () => {
    agent.setMemoryContext({
      agentMemory: '',
      userMemory: []
    })
    const prompt = (agent as any).getEnhancedSystemPrompt()
    expect(prompt).not.toContain('工作记忆')
  })

  it('should not include 关于用户 section when userMemory is empty array', () => {
    agent.setMemoryContext({
      agentMemory: 'some memory',
      userMemory: []
    })
    const prompt = (agent as any).getEnhancedSystemPrompt()
    expect(prompt).not.toContain('关于用户')
  })

  it('should truncate agentMemory exceeding 2000 chars', () => {
    const longText = 'A'.repeat(3000)
    agent.setMemoryContext({ agentMemory: longText, userMemory: [] })
    const prompt = (agent as any).getEnhancedSystemPrompt()
    // The entire prompt should not contain the full 3000-char string
    expect(prompt).not.toContain('A'.repeat(3000))
    expect(prompt).toContain('...')
  })

  it('should truncate userMemory exceeding 2000 chars', () => {
    const longFact = 'B'.repeat(3000)
    agent.setMemoryContext({ agentMemory: '', userMemory: [longFact] })
    const prompt = (agent as any).getEnhancedSystemPrompt()
    expect(prompt).not.toContain('B'.repeat(3000))
    expect(prompt).toContain('...')
  })

  it('should keep skills section before memory sections', () => {
    agent.setSkills([{ name: 'Code Review', content: 'Review code carefully', tags: [] }])
    agent.setMemoryContext({ agentMemory: 'Agent memory', userMemory: ['User fact'] })

    const prompt = (agent as any).getEnhancedSystemPrompt()
    const skillsIdx = prompt.indexOf('以下是你的专业技能')
    const agentMemIdx = prompt.indexOf('工作记忆')
    const userMemIdx = prompt.indexOf('关于用户')

    expect(skillsIdx).toBeLessThan(agentMemIdx)
    expect(agentMemIdx).toBeLessThan(userMemIdx)
  })
})
