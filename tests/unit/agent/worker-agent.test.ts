import { describe, it, expect, vi } from 'vitest'
import { WorkerAgent } from '../../../src/main/agent/WorkerAgent'
import { AgentBus } from '../../../src/main/agent/AgentBus'
import { ToolRegistry } from '../../../src/main/tool/ToolRegistry'
import type { AgentContext } from '../../../src/main/agent/types'
import type { ToolDefinition } from '../../../src/main/llm/types'
import type { ToolExecutor } from '../../../src/main/tool/types'

function makeToolExecutor(name: string): ToolExecutor {
  const definition: ToolDefinition = {
    type: 'function',
    function: {
      name,
      description: `Tool ${name}`,
      parameters: { type: 'object', properties: {} }
    }
  }
  return {
    definition,
    execute: vi.fn().mockResolvedValue({ success: true, output: `${name} result` })
  }
}

function makeContext(registry?: ToolRegistry): AgentContext {
  return {
    userId: 'u1',
    workspaceId: 'ws1',
    conversationId: 'c1',
    llmClient: {
      provider: 'test',
      chat: vi.fn().mockResolvedValue({
        content: 'worker response',
        model: 'test',
        usage: { promptTokens: 10, completionTokens: 5 },
        finishReason: 'stop'
      }),
      chatStream: vi.fn()
    },
    memories: [],
    toolRegistry: registry
  }
}

describe('WorkerAgent', () => {
  it('should have layer = "worker"', () => {
    const bus = new AgentBus()
    const agent = new WorkerAgent(
      { name: 'worker1', description: 'Test worker', systemPrompt: 'You are a worker', capabilities: [], execution: 'worker' },
      bus,
      { managerName: 'manager1', allowedTools: [] }
    )
    expect(agent.layer).toBe('worker')
    bus.dispose()
  })

  it('should store managerName and allowedTools from options', () => {
    const bus = new AgentBus()
    const agent = new WorkerAgent(
      { name: 'coder', description: 'Coding worker', systemPrompt: 'You are a coder', capabilities: ['coding'], execution: 'worker' },
      bus,
      { managerName: 'dev-manager', allowedTools: ['run_command', 'file_operation'] }
    )
    expect(agent.managerName).toBe('dev-manager')
    expect(agent.allowedTools).toEqual(['run_command', 'file_operation'])
    bus.dispose()
  })

  it('resolveTools should only return tools in allowedTools list', () => {
    const bus = new AgentBus()
    const registry = new ToolRegistry()
    registry.register(makeToolExecutor('run_command'))
    registry.register(makeToolExecutor('file_operation'))
    registry.register(makeToolExecutor('http_request'))

    const agent = new WorkerAgent(
      {
        name: 'worker2',
        description: 'Worker with tools',
        systemPrompt: 'You are a worker',
        capabilities: [],
        execution: 'worker',
        tools: ['run_command', 'file_operation', 'http_request']
      },
      bus,
      { managerName: 'manager1', allowedTools: ['run_command', 'file_operation'] }
    )

    // Access via public wrapper — expose via subclass for testing
    class TestWorkerAgent extends WorkerAgent {
      public testResolveTools(ctx: AgentContext) {
        return this.resolveTools(ctx)
      }
    }
    const testAgent = new TestWorkerAgent(
      {
        name: 'worker-test',
        description: 'Worker for test',
        systemPrompt: 'You are a worker',
        capabilities: [],
        execution: 'worker',
        tools: ['run_command', 'file_operation', 'http_request']
      },
      bus,
      { managerName: 'manager1', allowedTools: ['run_command', 'file_operation'] }
    )

    const ctx = makeContext(registry)
    const tools = testAgent.testResolveTools(ctx)
    const names = tools.map(t => t.function.name)
    expect(names).toContain('run_command')
    expect(names).toContain('file_operation')
    expect(names).not.toContain('http_request')
    bus.dispose()
  })

  it('resolveTools returns empty array when allowedTools is empty', () => {
    const bus = new AgentBus()
    const registry = new ToolRegistry()
    registry.register(makeToolExecutor('run_command'))

    class TestWorkerAgent extends WorkerAgent {
      public testResolveTools(ctx: AgentContext) {
        return this.resolveTools(ctx)
      }
    }

    const agent = new TestWorkerAgent(
      {
        name: 'worker-empty',
        description: 'Worker with no allowed tools',
        systemPrompt: 'You are a worker',
        capabilities: [],
        execution: 'worker',
        tools: ['run_command']
      },
      bus,
      { managerName: 'manager1', allowedTools: [] }
    )

    const tools = agent.testResolveTools(makeContext(registry))
    expect(tools).toEqual([])
    bus.dispose()
  })

  it('resolveTools returns empty array when no toolRegistry in context', () => {
    const bus = new AgentBus()

    class TestWorkerAgent extends WorkerAgent {
      public testResolveTools(ctx: AgentContext) {
        return this.resolveTools(ctx)
      }
    }

    const agent = new TestWorkerAgent(
      {
        name: 'worker-no-registry',
        description: 'Worker',
        systemPrompt: 'You are a worker',
        capabilities: [],
        execution: 'worker',
        tools: ['run_command']
      },
      bus,
      { managerName: 'manager1', allowedTools: ['run_command'] }
    )

    const tools = agent.testResolveTools(makeContext(undefined))
    expect(tools).toEqual([])
    bus.dispose()
  })

  it('should extend BaseAgent and inherit execute behavior', async () => {
    const bus = new AgentBus()
    const events: string[] = []
    bus.on('task.started', () => events.push('started'))
    bus.on('task.completed', () => events.push('completed'))

    const agent = new WorkerAgent(
      {
        name: 'exec-worker',
        description: 'Executable worker',
        systemPrompt: 'You are a worker',
        capabilities: [],
        execution: 'worker'
      },
      bus,
      { managerName: 'manager1', allowedTools: [] }
    )

    const result = await agent.execute(
      { id: 'task-1', type: 'test', description: 'do something', input: {}, priority: 5 },
      makeContext()
    )

    expect(result.status).toBe('completed')
    expect(result.output).toBe('worker response')
    expect(events).toEqual(['started', 'completed'])
    bus.dispose()
  })

  it('allowedTools filters correctly when only a subset of config.tools is allowed', () => {
    const bus = new AgentBus()
    const registry = new ToolRegistry()
    registry.register(makeToolExecutor('tool_a'))
    registry.register(makeToolExecutor('tool_b'))
    registry.register(makeToolExecutor('tool_c'))

    class TestWorkerAgent extends WorkerAgent {
      public testResolveTools(ctx: AgentContext) {
        return this.resolveTools(ctx)
      }
    }

    const agent = new TestWorkerAgent(
      {
        name: 'worker-subset',
        description: 'Worker with subset',
        systemPrompt: 'You are a worker',
        capabilities: [],
        execution: 'worker',
        tools: ['tool_a', 'tool_b', 'tool_c']
      },
      bus,
      { managerName: 'manager1', allowedTools: ['tool_b'] }
    )

    const tools = agent.testResolveTools(makeContext(registry))
    expect(tools).toHaveLength(1)
    expect(tools[0].function.name).toBe('tool_b')
    bus.dispose()
  })
})
