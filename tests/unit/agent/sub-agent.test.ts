import { describe, it, expect, vi } from 'vitest'
import { SubAgent } from '../../../src/main/agent/SubAgent'
import { AgentBus } from '../../../src/main/agent/AgentBus'
import type { AgentTask, AgentTaskResult, AgentContext } from '../../../src/main/agent/types'

class TestAgent extends SubAgent {
  constructor(bus: AgentBus) {
    super({
      name: 'test',
      description: 'Test agent',
      systemPrompt: 'You are a test agent',
      capabilities: ['test'],
      execution: 'main'
    }, bus)
  }

  protected async run(task: AgentTask, context: AgentContext): Promise<AgentTaskResult> {
    const messages = this.buildMessages(task, context)
    const response = await context.llmClient.chat({ messages })
    return {
      taskId: task.id,
      agentName: this.config.name,
      status: 'completed',
      output: response.content,
      summary: 'test done',
      usage: response.usage,
      durationMs: 0
    }
  }
}

const mockLLMClient = {
  provider: 'test' as const,
  chat: vi.fn().mockResolvedValue({
    content: 'test response',
    model: 'test',
    usage: { promptTokens: 10, completionTokens: 5 },
    finishReason: 'stop'
  }),
  chatStream: vi.fn()
}

describe('SubAgent', () => {
  it('should execute task and emit events', async () => {
    const bus = new AgentBus()
    const agent = new TestAgent(bus)
    const events: string[] = []
    bus.on('task.started', () => events.push('started'))
    bus.on('task.completed', () => events.push('completed'))

    const result = await agent.execute(
      { id: 't1', type: 'test', description: 'test task', input: {}, priority: 5 },
      { userId: 'u1', conversationId: 'c1', llmClient: mockLLMClient, memories: [] }
    )

    expect(result.status).toBe('completed')
    expect(result.output).toBe('test response')
    expect(result.durationMs).toBeGreaterThanOrEqual(0)
    expect(events).toEqual(['started', 'completed'])
    bus.dispose()
  })

  it('should return cancelled result when abortSignal is already aborted', async () => {
    const bus = new AgentBus()
    const agent = new TestAgent(bus)
    const abortController = new AbortController()
    abortController.abort()

    const result = await agent.execute(
      { id: 't2', type: 'test', description: 'test', input: {}, priority: 5 },
      { userId: 'u1', conversationId: 'c1', llmClient: mockLLMClient, memories: [], abortSignal: abortController.signal }
    )

    expect(result.status).toBe('cancelled')
    bus.dispose()
  })

  it('should handle errors and emit task.failed', async () => {
    const bus = new AgentBus()
    const failClient = {
      ...mockLLMClient,
      chat: vi.fn().mockRejectedValue(new Error('LLM error'))
    }
    const agent = new TestAgent(bus)
    const events: string[] = []
    bus.on('task.failed', () => events.push('failed'))

    const result = await agent.execute(
      { id: 't3', type: 'test', description: 'fail test', input: {}, priority: 5 },
      { userId: 'u1', conversationId: 'c1', llmClient: failClient, memories: [] }
    )

    expect(result.status).toBe('failed')
    expect(events).toEqual(['failed'])
    bus.dispose()
  })

  it('should handle mid-execution AbortError as cancellation', async () => {
    const bus = new AgentBus()
    const abortError = new Error('The operation was aborted')
    abortError.name = 'AbortError'
    const abortClient = {
      ...mockLLMClient,
      chat: vi.fn().mockRejectedValue(abortError)
    }
    const agent = new TestAgent(bus)
    const events: string[] = []
    bus.on('task.cancelled', () => events.push('cancelled'))

    const result = await agent.execute(
      { id: 't5', type: 'test', description: 'abort mid-exec', input: {}, priority: 5 },
      { userId: 'u1', conversationId: 'c1', llmClient: abortClient, memories: [] }
    )

    expect(result.status).toBe('cancelled')
    expect(events).toEqual(['cancelled'])
    bus.dispose()
  })

  it('should include memories in messages', async () => {
    const bus = new AgentBus()
    const agent = new TestAgent(bus)

    await agent.execute(
      { id: 't4', type: 'test', description: 'memory test', input: {}, priority: 5 },
      { userId: 'u1', conversationId: 'c1', llmClient: mockLLMClient, memories: ['memory1', 'memory2'] }
    )

    const chatCall = mockLLMClient.chat.mock.calls[mockLLMClient.chat.mock.calls.length - 1][0]
    expect(chatCall.messages).toHaveLength(3) // system + memories + user
    expect(chatCall.messages[1].content).toContain('memory1')
    expect(chatCall.messages[1].content).toContain('memory2')
    bus.dispose()
  })
})
