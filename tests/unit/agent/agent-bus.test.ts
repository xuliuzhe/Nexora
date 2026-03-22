import { describe, it, expect, vi } from 'vitest'
import { AgentBus } from '../../../src/main/agent/AgentBus'

describe('AgentBus', () => {
  it('should emit and receive events', () => {
    const bus = new AgentBus()
    const handler = vi.fn()
    bus.on('task.completed', handler)
    bus.emit({
      type: 'task.completed', agentName: 'coder',
      taskId: 't1', data: { output: 'done' }, timestamp: Date.now()
    })
    expect(handler).toHaveBeenCalledOnce()
    bus.dispose()
  })

  it('should emit to agent-specific channel', () => {
    const bus = new AgentBus()
    const handler = vi.fn()
    bus.on('agent:coder', handler)
    bus.emit({
      type: 'task.completed', agentName: 'coder',
      taskId: 't1', data: {}, timestamp: Date.now()
    })
    expect(handler).toHaveBeenCalledOnce()
    bus.dispose()
  })

  it('should wait for task completion', async () => {
    const bus = new AgentBus()
    setTimeout(() => {
      bus.emit({
        type: 'task.completed', agentName: 'coder',
        taskId: 't1', data: {}, timestamp: Date.now()
      })
    }, 50)
    const event = await bus.waitForTask('t1', 1000)
    expect(event.type).toBe('task.completed')
    bus.dispose()
  })

  it('should timeout on waitForTask', async () => {
    const bus = new AgentBus()
    await expect(bus.waitForTask('t-never', 100)).rejects.toThrow('timed out')
    bus.dispose()
  })

  it('should cleanup task listeners (prevent memory leak)', () => {
    const bus = new AgentBus()
    const handler = vi.fn()
    bus.on('task:t1', handler)
    bus.cleanupTask('t1')
    bus.emit({ type: 'task.completed', agentName: 'a', taskId: 't1', data: {}, timestamp: 0 })
    expect(handler).not.toHaveBeenCalled()
    bus.dispose()
  })

  it('should remove all listeners on dispose', () => {
    const bus = new AgentBus()
    const handler = vi.fn()
    bus.on('task.completed', handler)
    bus.dispose()
    expect(bus.getListenerCount()).toBe(0)
  })
})
