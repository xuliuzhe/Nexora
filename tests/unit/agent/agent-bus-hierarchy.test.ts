import { describe, it, expect, vi } from 'vitest'
import { AgentBus } from '../../../src/main/agent/AgentBus'
import type { AgentRelation } from '../../../src/main/agent/AgentBus'

const mkEvent = (overrides: Partial<Parameters<AgentBus['emit']>[0]> = {}) => ({
  type: 'task.assign' as const,
  agentName: 'manager',
  taskId: 't1',
  data: {},
  timestamp: Date.now(),
  ...overrides,
})

describe('AgentBus — 层级拓扑与定向订阅', () => {
  const relations: AgentRelation[] = [
    { name: 'director', layer: 'director', subordinates: ['manager'], peers: [] },
    { name: 'manager', layer: 'manager', superior: 'director', subordinates: ['worker-a', 'worker-b'], peers: ['manager-2'] },
    { name: 'manager-2', layer: 'manager', superior: 'director', subordinates: [], peers: ['manager'] },
    { name: 'worker-a', layer: 'worker', superior: 'manager', subordinates: [], peers: ['worker-b'] },
    { name: 'worker-b', layer: 'worker', superior: 'manager', subordinates: [], peers: ['worker-a'] },
  ]

  it('registerHierarchy 后可通过 getRelation 查到关系', () => {
    const bus = new AgentBus()
    bus.registerHierarchy(relations)
    const rel = bus.getRelation('manager')
    expect(rel).toBeDefined()
    expect(rel!.layer).toBe('manager')
    expect(rel!.superior).toBe('director')
    expect(rel!.subordinates).toContain('worker-a')
    bus.dispose()
  })

  it('getRelation 对未注册的 agent 返回 undefined', () => {
    const bus = new AgentBus()
    expect(bus.getRelation('ghost')).toBeUndefined()
    bus.dispose()
  })

  it('onFromSuperior：只在 source 为上级时触发', () => {
    const bus = new AgentBus()
    bus.registerHierarchy(relations)
    const handler = vi.fn()
    bus.onFromSuperior('manager', handler)

    // 来自上级 director → 应触发
    bus.emit(mkEvent({ source: 'director', agentName: 'director' }))
    expect(handler).toHaveBeenCalledTimes(1)

    // 来自下属 worker-a → 不应触发
    bus.emit(mkEvent({ source: 'worker-a', agentName: 'worker-a' }))
    expect(handler).toHaveBeenCalledTimes(1)

    // 来自同级 manager-2 → 不应触发
    bus.emit(mkEvent({ source: 'manager-2', agentName: 'manager-2' }))
    expect(handler).toHaveBeenCalledTimes(1)

    bus.dispose()
  })

  it('onFromSuperior：agent 无上级时永不触发', () => {
    const bus = new AgentBus()
    bus.registerHierarchy(relations)
    const handler = vi.fn()
    bus.onFromSuperior('director', handler)
    bus.emit(mkEvent({ source: 'manager', agentName: 'manager' }))
    expect(handler).not.toHaveBeenCalled()
    bus.dispose()
  })

  it('onFromSubordinate：只在 source 为下属时触发', () => {
    const bus = new AgentBus()
    bus.registerHierarchy(relations)
    const handler = vi.fn()
    bus.onFromSubordinate('manager', handler)

    // 来自下属 worker-a → 应触发
    bus.emit(mkEvent({ source: 'worker-a', agentName: 'worker-a' }))
    expect(handler).toHaveBeenCalledTimes(1)

    // 来自下属 worker-b → 应触发
    bus.emit(mkEvent({ source: 'worker-b', agentName: 'worker-b' }))
    expect(handler).toHaveBeenCalledTimes(2)

    // 来自上级 director → 不应触发
    bus.emit(mkEvent({ source: 'director', agentName: 'director' }))
    expect(handler).toHaveBeenCalledTimes(2)

    bus.dispose()
  })

  it('onFromSubordinate：agent 无下属时永不触发', () => {
    const bus = new AgentBus()
    bus.registerHierarchy(relations)
    const handler = vi.fn()
    bus.onFromSubordinate('worker-a', handler)
    bus.emit(mkEvent({ source: 'manager', agentName: 'manager' }))
    expect(handler).not.toHaveBeenCalled()
    bus.dispose()
  })

  it('onFromPeer：只在 source 为同级时触发', () => {
    const bus = new AgentBus()
    bus.registerHierarchy(relations)
    const handler = vi.fn()
    bus.onFromPeer('manager', handler)

    // 来自同级 manager-2 → 应触发
    bus.emit(mkEvent({ source: 'manager-2', agentName: 'manager-2' }))
    expect(handler).toHaveBeenCalledTimes(1)

    // 来自上级 director → 不应触发
    bus.emit(mkEvent({ source: 'director', agentName: 'director' }))
    expect(handler).toHaveBeenCalledTimes(1)

    // 来自下属 worker-a → 不应触发
    bus.emit(mkEvent({ source: 'worker-a', agentName: 'worker-a' }))
    expect(handler).toHaveBeenCalledTimes(1)

    bus.dispose()
  })

  it('onFromPeer：没有同级时永不触发', () => {
    const bus = new AgentBus()
    bus.registerHierarchy(relations)
    const handler = vi.fn()
    bus.onFromPeer('director', handler)
    bus.emit(mkEvent({ source: 'manager', agentName: 'manager' }))
    expect(handler).not.toHaveBeenCalled()
    bus.dispose()
  })

  it('broadcast：emits event with target="*"', () => {
    const bus = new AgentBus()
    const handler = vi.fn()
    bus.on('broadcast.context', handler)
    bus.broadcast('broadcast.context', { msg: 'hello' })
    expect(handler).toHaveBeenCalledOnce()
    const event = handler.mock.calls[0][0]
    expect(event.target).toBe('*')
    expect(event.type).toBe('broadcast.context')
    bus.dispose()
  })

  it('emit 会触发通配符 "*" 事件', () => {
    const bus = new AgentBus()
    const wildcardHandler = vi.fn()
    ;(bus as any).emitter.on('*', wildcardHandler)
    bus.emit(mkEvent())
    expect(wildcardHandler).toHaveBeenCalledOnce()
    bus.dispose()
  })

  it('registerHierarchy 多次调用会合并（后注册覆盖同名）', () => {
    const bus = new AgentBus()
    bus.registerHierarchy([
      { name: 'alpha', layer: 'director', subordinates: ['beta'], peers: [] },
    ])
    bus.registerHierarchy([
      { name: 'alpha', layer: 'manager', subordinates: ['gamma'], peers: [] },
    ])
    const rel = bus.getRelation('alpha')
    expect(rel!.layer).toBe('manager')
    expect(rel!.subordinates).toContain('gamma')
    bus.dispose()
  })

  it('方向性订阅在 bus.dispose() 后不再触发', () => {
    const bus = new AgentBus()
    bus.registerHierarchy(relations)
    const handler = vi.fn()
    bus.onFromSuperior('manager', handler)
    bus.dispose()
    // 直接向底层 emitter 发事件（bus 已清空所有监听器）
    bus.emit(mkEvent({ source: 'director', agentName: 'director' }))
    expect(handler).not.toHaveBeenCalled()
  })
})
