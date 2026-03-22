import { describe, it, expect, vi } from 'vitest'
import { TaskDispatcher } from '../../../src/main/agent/TaskDispatcher'
import { AgentRegistry } from '../../../src/main/agent/AgentRegistry'
import { AgentBus } from '../../../src/main/agent/AgentBus'
import { CodingAgent } from '../../../src/main/agent/builtin/CodingAgent'
import { ResearchAgent } from '../../../src/main/agent/builtin/ResearchAgent'

describe('TaskDispatcher', () => {
  it('should parse LLM response into tasks with dependencies', async () => {
    const mockClient = {
      provider: 'test' as const,
      chat: vi.fn().mockResolvedValue({
        content: JSON.stringify({
          analysis: 'need coding and research',
          tasks: [
            { type: 'research', description: 'search for best practices', priority: 8 },
            { type: 'coding', description: 'write the implementation', priority: 7, dependsOn: [0] }
          ]
        }),
        model: 'test', usage: { promptTokens: 0, completionTokens: 0 }, finishReason: 'stop'
      }),
      chatStream: vi.fn()
    }

    const bus = new AgentBus()
    const registry = new AgentRegistry()
    registry.register(new CodingAgent(bus))
    registry.register(new ResearchAgent(bus))
    const dispatcher = new TaskDispatcher(registry, mockClient)
    const tasks = await dispatcher.dispatch('help me build X', {} as any)

    expect(tasks).toHaveLength(2)
    expect(tasks[0].type).toBe('research')
    expect(tasks[1].type).toBe('coding')
    expect(tasks[1].dependsOn).toContain(tasks[0].id)
    bus.dispose()
  })

  it('should fallback to single task on parse error', async () => {
    const mockClient = {
      provider: 'test' as const,
      chat: vi.fn().mockResolvedValue({
        content: 'not json', model: 'test',
        usage: { promptTokens: 0, completionTokens: 0 }, finishReason: 'stop'
      }),
      chatStream: vi.fn()
    }

    const bus = new AgentBus()
    const registry = new AgentRegistry()
    registry.register(new CodingAgent(bus))
    const dispatcher = new TaskDispatcher(registry, mockClient)
    const tasks = await dispatcher.dispatch('test', {} as any)
    expect(tasks).toHaveLength(1)
    bus.dispose()
  })

  it('should handle single task response', async () => {
    const mockClient = {
      provider: 'test' as const,
      chat: vi.fn().mockResolvedValue({
        content: JSON.stringify({
          analysis: 'simple coding task',
          tasks: [{ type: 'coding', description: 'write function', priority: 5 }]
        }),
        model: 'test', usage: { promptTokens: 0, completionTokens: 0 }, finishReason: 'stop'
      }),
      chatStream: vi.fn()
    }

    const registry = new AgentRegistry()
    const dispatcher = new TaskDispatcher(registry, mockClient)
    const tasks = await dispatcher.dispatch('write a function', {} as any)
    expect(tasks).toHaveLength(1)
    expect(tasks[0].type).toBe('coding')
    expect(tasks[0].dependsOn).toEqual([])
  })
})
