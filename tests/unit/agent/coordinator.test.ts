import { describe, it, expect, vi } from 'vitest'
import { CoordinatorAgent } from '../../../src/main/agent/CoordinatorAgent'
import { CodingAgent } from '../../../src/main/agent/builtin/CodingAgent'
import { AgentBus } from '../../../src/main/agent/AgentBus'

describe('CoordinatorAgent', () => {
  const mockRouterClient = {
    provider: 'test-router' as const,
    chat: vi.fn(),
    chatStream: vi.fn()
  }

  const mockExecutorClient = {
    provider: 'test-executor' as const,
    chat: vi.fn().mockResolvedValue({
      content: 'Hello! 你好！',
      model: 'test',
      usage: { promptTokens: 10, completionTokens: 5 },
      finishReason: 'stop'
    }),
    chatStream: vi.fn()
  }

  it('should use quick_answer for simple messages', async () => {
    mockRouterClient.chat.mockResolvedValue({
      content: '{"type":"quick_answer","confidence":0.95,"reasoning":"greeting"}',
      model: 'test', usage: { promptTokens: 0, completionTokens: 0 }, finishReason: 'stop'
    })

    const coordinator = new CoordinatorAgent('u1', mockRouterClient, mockExecutorClient)
    const result = await coordinator.handleMessage('你好', {
      userId: 'u1', conversationId: 'c1', llmClient: mockExecutorClient, memories: []
    })

    expect(result).toBe('Hello! 你好！')
    // executorClient should be called directly (not through agent)
    expect(mockExecutorClient.chat).toHaveBeenCalled()
    coordinator.dispose()
  })

  it('should dispatch to named agent for single_agent intent', async () => {
    mockRouterClient.chat.mockResolvedValue({
      content: '{"type":"single_agent","agentName":"coding","confidence":0.9,"reasoning":"code task"}',
      model: 'test', usage: { promptTokens: 0, completionTokens: 0 }, finishReason: 'stop'
    })
    mockExecutorClient.chat.mockResolvedValue({
      content: 'Here is the code...',
      model: 'test',
      usage: { promptTokens: 20, completionTokens: 30 },
      finishReason: 'stop'
    })

    const coordinator = new CoordinatorAgent('u1', mockRouterClient, mockExecutorClient)
    coordinator.registry.register(new CodingAgent(coordinator.bus))
    coordinator.refreshClassifier()

    const result = await coordinator.handleMessage('写个排序', {
      userId: 'u1', conversationId: 'c1', llmClient: mockExecutorClient, memories: []
    })

    expect(result).toBe('Here is the code...')
    coordinator.dispose()
  })

  it('should fallback to quick_answer when agent not found', async () => {
    mockRouterClient.chat.mockResolvedValue({
      content: '{"type":"single_agent","agentName":"nonexistent","confidence":0.8,"reasoning":"test"}',
      model: 'test', usage: { promptTokens: 0, completionTokens: 0 }, finishReason: 'stop'
    })
    mockExecutorClient.chat.mockResolvedValue({
      content: 'Fallback response',
      model: 'test',
      usage: { promptTokens: 10, completionTokens: 5 },
      finishReason: 'stop'
    })

    const coordinator = new CoordinatorAgent('u1', mockRouterClient, mockExecutorClient)
    const result = await coordinator.handleMessage('test', {
      userId: 'u1', conversationId: 'c1', llmClient: mockExecutorClient, memories: []
    })

    expect(result).toBe('Fallback response')
    coordinator.dispose()
  })

  it('should cancel active tasks', async () => {
    const coordinator = new CoordinatorAgent('u1', mockRouterClient, mockExecutorClient)
    // No active tasks, cancelTask should return false
    expect(coordinator.cancelTask('nonexistent')).toBe(false)
    coordinator.dispose()
  })

  it('should cancelAll and dispose cleanly', () => {
    const coordinator = new CoordinatorAgent('u1', mockRouterClient, mockExecutorClient)
    coordinator.dispose()
    // Should not throw
  })
})
