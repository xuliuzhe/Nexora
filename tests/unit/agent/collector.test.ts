import { describe, it, expect, vi } from 'vitest'
import { TaskCollector } from '../../../src/main/agent/TaskCollector'

describe('TaskCollector', () => {
  const mockClient = {
    provider: 'test' as const,
    chat: vi.fn().mockResolvedValue({
      content: '汇总: 完成了编码和调研任务。',
      model: 'test', usage: { promptTokens: 0, completionTokens: 0 }, finishReason: 'stop'
    }),
    chatStream: vi.fn()
  }

  it('should return single result directly without LLM call', async () => {
    const collector = new TaskCollector(mockClient)
    const result = await collector.summarize([
      { taskId: 't1', agentName: 'coding', status: 'completed', output: 'code done', summary: 'done', durationMs: 100 }
    ], {} as any)
    expect(result).toBe('code done')
    expect(mockClient.chat).not.toHaveBeenCalled()
  })

  it('should summarize multiple results via LLM', async () => {
    mockClient.chat.mockClear()
    const collector = new TaskCollector(mockClient)
    const result = await collector.summarize([
      { taskId: 't1', agentName: 'research', status: 'completed', output: 'research done', summary: 'researched', durationMs: 100 },
      { taskId: 't2', agentName: 'coding', status: 'completed', output: 'code done', summary: 'coded', durationMs: 200 }
    ], {} as any)
    expect(mockClient.chat).toHaveBeenCalled()
    expect(result).toContain('汇总')
  })

  it('should summarize mixed results including failures', async () => {
    mockClient.chat.mockClear()
    const collector = new TaskCollector(mockClient)
    await collector.summarize([
      { taskId: 't1', agentName: 'coding', status: 'completed', output: 'ok', summary: 'ok', durationMs: 100 },
      { taskId: 't2', agentName: 'file', status: 'failed', output: 'err', summary: 'failed', durationMs: 50 }
    ], {} as any)
    expect(mockClient.chat).toHaveBeenCalled()
    // The prompt sent to LLM should contain both results
    const callArgs = mockClient.chat.mock.calls[0][0]
    expect(callArgs.messages[1].content).toContain('completed')
    expect(callArgs.messages[1].content).toContain('failed')
  })
})
