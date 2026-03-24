import { describe, it, expect, vi, beforeEach } from 'vitest'

// Mock electron before importing relay
vi.mock('electron', () => ({
  BrowserWindow: {
    getAllWindows: vi.fn(() => [])
  }
}))

import { AgentBus } from '../../../src/main/agent/AgentBus'
import { registerAgentEventRelay, type AgentActivityEvent } from '../../../src/main/bridge/agentEventRelay'
import type { AgentEvent } from '../../../src/main/agent/types'

function makeEvent(overrides: Partial<AgentEvent> = {}): AgentEvent {
  return {
    type: 'task.started',
    agentName: 'coding',
    taskId: 'task-001',
    data: {},
    timestamp: Date.now(),
    ...overrides,
  }
}

describe('registerAgentEventRelay', () => {
  let bus: AgentBus
  let mockSend: ReturnType<typeof vi.fn>

  beforeEach(async () => {
    bus = new AgentBus()
    mockSend = vi.fn()

    const { BrowserWindow } = await import('electron')
    ;(BrowserWindow.getAllWindows as any).mockReturnValue([
      { isDestroyed: () => false, webContents: { send: mockSend } }
    ])

    registerAgentEventRelay(bus)
  })

  it('should forward task.started as working status', () => {
    bus.emit(makeEvent({ type: 'task.started', agentName: 'coding' }))
    expect(mockSend).toHaveBeenCalledTimes(1)
    const [channel, payload] = mockSend.mock.calls[0] as [string, AgentActivityEvent]
    expect(channel).toBe('event:agent:activity')
    expect(payload.status).toBe('working')
    expect(payload.agentName).toBe('coding')
    expect(payload.eventType).toBe('task.started')
  })

  it('should forward task.assign as working status', () => {
    bus.emit(makeEvent({ type: 'task.assign', agentName: 'research' }))
    const [, payload] = mockSend.mock.calls[0] as [string, AgentActivityEvent]
    expect(payload.status).toBe('working')
    expect(payload.agentName).toBe('research')
  })

  it('should forward task.completed as completed status', () => {
    bus.emit(makeEvent({ type: 'task.completed', agentName: 'summary' }))
    const [, payload] = mockSend.mock.calls[0] as [string, AgentActivityEvent]
    expect(payload.status).toBe('completed')
  })

  it('should forward task.failed as error status', () => {
    bus.emit(makeEvent({ type: 'task.failed', agentName: 'coding' }))
    const [, payload] = mockSend.mock.calls[0] as [string, AgentActivityEvent]
    expect(payload.status).toBe('error')
  })

  it('should forward collab.request as collaborating status', () => {
    bus.emit(makeEvent({ type: 'collab.request', agentName: 'dev_mgr' }))
    const [, payload] = mockSend.mock.calls[0] as [string, AgentActivityEvent]
    expect(payload.status).toBe('collaborating')
  })

  it('should forward collab.response as idle status', () => {
    bus.emit(makeEvent({ type: 'collab.response', agentName: 'research_mgr' }))
    const [, payload] = mockSend.mock.calls[0] as [string, AgentActivityEvent]
    expect(payload.status).toBe('idle')
  })

  it('should infer layer as worker for unknown agents', () => {
    bus.emit(makeEvent({ type: 'task.progress', agentName: 'coding' }))
    const [, payload] = mockSend.mock.calls[0] as [string, AgentActivityEvent]
    expect(payload.agentLayer).toBe('worker')
  })

  it('should infer layer as manager for _mgr suffixed agents', () => {
    bus.emit(makeEvent({ type: 'task.progress', agentName: 'dev_mgr' }))
    const [, payload] = mockSend.mock.calls[0] as [string, AgentActivityEvent]
    expect(payload.agentLayer).toBe('manager')
  })

  it('should infer layer as director for director-prefixed agents', () => {
    bus.emit(makeEvent({ type: 'task.progress', agentName: 'director-user-1' }))
    const [, payload] = mockSend.mock.calls[0] as [string, AgentActivityEvent]
    expect(payload.agentLayer).toBe('director')
  })

  it('should use hierarchy layer when registered', () => {
    bus.registerHierarchy([
      { name: 'research_mgr', layer: 'manager', subordinates: ['research'], peers: [] }
    ])
    bus.emit(makeEvent({ type: 'task.progress', agentName: 'research_mgr' }))
    const [, payload] = mockSend.mock.calls[0] as [string, AgentActivityEvent]
    expect(payload.agentLayer).toBe('manager')
  })

  it('should extract description from event data.description', () => {
    bus.emit(makeEvent({
      type: 'task.assign',
      agentName: 'coding',
      data: { description: 'Write unit tests' }
    }))
    const [, payload] = mockSend.mock.calls[0] as [string, AgentActivityEvent]
    expect(payload.description).toBe('Write unit tests')
  })

  it('should extract description from event data.task.description', () => {
    bus.emit(makeEvent({
      type: 'task.assign',
      agentName: 'coding',
      data: { task: { description: 'Refactor module' } }
    }))
    const [, payload] = mockSend.mock.calls[0] as [string, AgentActivityEvent]
    expect(payload.description).toBe('Refactor module')
  })

  it('should skip broadcast events from bus itself', () => {
    bus.broadcast('broadcast.context', { info: 'test' })
    // broadcast.context is not in EVENT_STATUS_MAP, so it should be skipped
    expect(mockSend).not.toHaveBeenCalled()
  })

  it('should not send to destroyed windows', async () => {
    const { BrowserWindow } = await import('electron')
    const destroyedSend = vi.fn()
    ;(BrowserWindow.getAllWindows as any).mockReturnValue([
      { isDestroyed: () => true, webContents: { send: destroyedSend } }
    ])

    bus.emit(makeEvent({ type: 'task.started', agentName: 'coding' }))
    expect(destroyedSend).not.toHaveBeenCalled()
  })

  it('should send to multiple open windows', async () => {
    const { BrowserWindow } = await import('electron')
    const send1 = vi.fn()
    const send2 = vi.fn()
    ;(BrowserWindow.getAllWindows as any).mockReturnValue([
      { isDestroyed: () => false, webContents: { send: send1 } },
      { isDestroyed: () => false, webContents: { send: send2 } }
    ])

    bus.emit(makeEvent({ type: 'task.started', agentName: 'coding' }))
    expect(send1).toHaveBeenCalledTimes(1)
    expect(send2).toHaveBeenCalledTimes(1)
  })

  it('should include taskId and timestamp in the payload', () => {
    const ts = Date.now()
    bus.emit(makeEvent({ type: 'task.started', agentName: 'coding', taskId: 'abc-123', timestamp: ts }))
    const [, payload] = mockSend.mock.calls[0] as [string, AgentActivityEvent]
    expect(payload.taskId).toBe('abc-123')
    expect(payload.timestamp).toBe(ts)
  })
})
