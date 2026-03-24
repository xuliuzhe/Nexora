import { describe, it, expect, vi } from 'vitest'
import { BaseAgent } from '../../../src/main/agent/BaseAgent'
import { AgentBus } from '../../../src/main/agent/AgentBus'
import type { AgentTask, AgentTaskResult, AgentContext } from '../../../src/main/agent/types'

class TestBaseAgent extends BaseAgent {
  constructor(bus: AgentBus) {
    super({
      name: 'base-test',
      description: 'Base agent test',
      systemPrompt: 'You are a base test agent',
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
      summary: 'base test done',
      usage: response.usage,
      durationMs: 0
    }
  }

  // 暴露 protected resolveTools 用于测试可见性
  public testResolveTools(context: AgentContext) {
    return this.resolveTools(context)
  }
}

const mockLLMClient = {
  provider: 'test' as const,
  chat: vi.fn().mockResolvedValue({
    content: 'base response',
    model: 'test',
    usage: { promptTokens: 10, completionTokens: 5 },
    finishReason: 'stop'
  }),
  chatStream: vi.fn()
}

describe('BaseAgent', () => {
  it('should execute task and emit events', async () => {
    const bus = new AgentBus()
    const agent = new TestBaseAgent(bus)
    const events: string[] = []
    bus.on('task.started', () => events.push('started'))
    bus.on('task.completed', () => events.push('completed'))

    const result = await agent.execute(
      { id: 't1', type: 'test', description: 'base task', input: {}, priority: 5 },
      { userId: 'u1', conversationId: 'c1', llmClient: mockLLMClient, memories: [] }
    )

    expect(result.status).toBe('completed')
    expect(result.output).toBe('base response')
    expect(result.durationMs).toBeGreaterThanOrEqual(0)
    expect(events).toEqual(['started', 'completed'])
    bus.dispose()
  })

  it('should return cancelled result when abortSignal is already aborted', async () => {
    const bus = new AgentBus()
    const agent = new TestBaseAgent(bus)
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
    const agent = new TestBaseAgent(bus)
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
    const agent = new TestBaseAgent(bus)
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
    const agent = new TestBaseAgent(bus)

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

  it('resolveTools should be accessible as protected (overridable from subclass)', () => {
    const bus = new AgentBus()
    const agent = new TestBaseAgent(bus)
    // resolveTools 现在是 protected，子类可以调用
    const tools = agent.testResolveTools({
      userId: 'u1',
      conversationId: 'c1',
      llmClient: mockLLMClient,
      memories: []
    })
    // 没有配置 tools，应返回空数组
    expect(tools).toEqual([])
    bus.dispose()
  })

  it('SubAgent alias should be backward compatible', async () => {
    // SubAgent 应该是 BaseAgent 的别名
    const { SubAgent } = await import('../../../src/main/agent/SubAgent')
    expect(SubAgent).toBe(BaseAgent)
  })
})
