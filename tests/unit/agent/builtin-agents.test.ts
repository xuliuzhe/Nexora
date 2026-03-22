import { describe, it, expect, vi } from 'vitest'
import { AgentBus } from '../../../src/main/agent/AgentBus'
import { CodingAgent } from '../../../src/main/agent/builtin/CodingAgent'
import { ResearchAgent } from '../../../src/main/agent/builtin/ResearchAgent'
import { FileAgent } from '../../../src/main/agent/builtin/FileAgent'
import { SummaryAgent } from '../../../src/main/agent/builtin/SummaryAgent'

const mockLLMClient = {
  provider: 'test' as const,
  chat: vi.fn().mockResolvedValue({
    content: 'agent response',
    model: 'test',
    usage: { promptTokens: 10, completionTokens: 5 },
    finishReason: 'stop'
  }),
  chatStream: vi.fn()
}

const baseContext = {
  userId: 'u1',
  conversationId: 'c1',
  llmClient: mockLLMClient,
  memories: []
}

describe('Builtin Agents', () => {
  it('CodingAgent should have correct config', () => {
    const bus = new AgentBus()
    const agent = new CodingAgent(bus)
    expect(agent.config.name).toBe('coding')
    expect(agent.config.execution).toBe('worker')
    expect(agent.config.capabilities).toContain('coding')
    bus.dispose()
  })

  it('CodingAgent should execute and return result', async () => {
    const bus = new AgentBus()
    const agent = new CodingAgent(bus)
    const result = await agent.execute(
      { id: 't1', type: 'coding', description: 'write code', input: {}, priority: 5 },
      baseContext
    )
    expect(result.status).toBe('completed')
    expect(result.agentName).toBe('coding')
    bus.dispose()
  })

  it('ResearchAgent should have correct config', () => {
    const bus = new AgentBus()
    const agent = new ResearchAgent(bus)
    expect(agent.config.name).toBe('research')
    expect(agent.config.execution).toBe('main')
    expect(agent.config.capabilities).toContain('research')
    bus.dispose()
  })

  it('FileAgent should have correct config', () => {
    const bus = new AgentBus()
    const agent = new FileAgent(bus)
    expect(agent.config.name).toBe('file')
    expect(agent.config.execution).toBe('worker')
    expect(agent.config.capabilities).toContain('file-read')
    bus.dispose()
  })

  it('SummaryAgent should have correct config', () => {
    const bus = new AgentBus()
    const agent = new SummaryAgent(bus)
    expect(agent.config.name).toBe('summary')
    expect(agent.config.execution).toBe('main')
    expect(agent.config.capabilities).toContain('summarize')
    bus.dispose()
  })
})
