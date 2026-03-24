import { describe, it, expect, vi, beforeEach } from 'vitest'
import { ManagerAgent } from '../../../src/main/agent/ManagerAgent'
import { WorkerAgent } from '../../../src/main/agent/WorkerAgent'
import { AgentBus } from '../../../src/main/agent/AgentBus'
import type { AgentConfig, AgentContext, AgentTask } from '../../../src/main/agent/types'

function makeConfig(name: string): AgentConfig {
  return {
    name,
    description: `${name} agent`,
    systemPrompt: `You are ${name}`,
    capabilities: [],
    execution: 'main'
  }
}

function makeContext(): AgentContext {
  return {
    userId: 'u1',
    workspaceId: 'ws1',
    conversationId: 'c1',
    llmClient: {
      provider: 'test',
      chat: vi.fn().mockResolvedValue({
        content: 'manager response',
        model: 'test',
        usage: { promptTokens: 10, completionTokens: 5 },
        finishReason: 'stop'
      }),
      chatStream: vi.fn()
    },
    memories: []
  }
}

function makeTask(id = 'task-1'): AgentTask {
  return {
    id,
    type: 'test',
    description: 'do something',
    input: {},
    priority: 5
  }
}

function makeWorker(bus: AgentBus, name: string, managerName: string): WorkerAgent {
  return new WorkerAgent(
    makeConfig(name),
    bus,
    { managerName, allowedTools: [] }
  )
}

describe('ManagerAgent', () => {
  let bus: AgentBus

  beforeEach(() => {
    bus = new AgentBus()
  })

  afterEach(() => {
    bus.dispose()
  })

  describe('construction', () => {
    it('should have layer = "manager"', () => {
      const agent = new ManagerAgent(makeConfig('manager1'), bus, { directorName: 'director1' })
      expect(agent.layer).toBe('manager')
    })

    it('should store directorName from options', () => {
      const agent = new ManagerAgent(makeConfig('manager1'), bus, { directorName: 'director1' })
      expect(agent.directorName).toBe('director1')
    })

    it('should start with an empty workers map', () => {
      const agent = new ManagerAgent(makeConfig('manager1'), bus, { directorName: 'director1' })
      expect(agent.listWorkers()).toHaveLength(0)
    })
  })

  describe('worker management', () => {
    it('registerWorker should add a worker', () => {
      const manager = new ManagerAgent(makeConfig('manager1'), bus, { directorName: 'director1' })
      const worker = makeWorker(bus, 'worker1', 'manager1')
      manager.registerWorker(worker)
      expect(manager.listWorkers()).toHaveLength(1)
    })

    it('getWorker should return a registered worker by name', () => {
      const manager = new ManagerAgent(makeConfig('manager1'), bus, { directorName: 'director1' })
      const worker = makeWorker(bus, 'worker1', 'manager1')
      manager.registerWorker(worker)
      expect(manager.getWorker('worker1')).toBe(worker)
    })

    it('getWorker should return undefined for unknown worker', () => {
      const manager = new ManagerAgent(makeConfig('manager1'), bus, { directorName: 'director1' })
      expect(manager.getWorker('nonexistent')).toBeUndefined()
    })

    it('listWorkers should return all registered workers', () => {
      const manager = new ManagerAgent(makeConfig('manager1'), bus, { directorName: 'director1' })
      const worker1 = makeWorker(bus, 'worker1', 'manager1')
      const worker2 = makeWorker(bus, 'worker2', 'manager1')
      manager.registerWorker(worker1)
      manager.registerWorker(worker2)
      const workers = manager.listWorkers()
      expect(workers).toHaveLength(2)
      expect(workers).toContain(worker1)
      expect(workers).toContain(worker2)
    })

    it('registerWorker uses config.name as the key', () => {
      const manager = new ManagerAgent(makeConfig('manager1'), bus, { directorName: 'director1' })
      const worker = makeWorker(bus, 'my-worker', 'manager1')
      manager.registerWorker(worker)
      expect(manager.getWorker('my-worker')).toBe(worker)
    })
  })

  describe('delegateToWorker', () => {
    it('should throw if worker not found', async () => {
      const manager = new ManagerAgent(makeConfig('manager1'), bus, { directorName: 'director1' })
      await expect(
        manager.delegateToWorker('unknown-worker', makeTask(), makeContext())
      ).rejects.toThrow(/unknown-worker/)
    })

    it('should emit task.assign before calling worker.execute', async () => {
      const manager = new ManagerAgent(makeConfig('manager1'), bus, { directorName: 'director1' })
      const worker = makeWorker(bus, 'worker1', 'manager1')
      const executeSpy = vi.spyOn(worker, 'execute').mockResolvedValue({
        taskId: 'task-1',
        agentName: 'worker1',
        status: 'completed',
        output: 'done',
        summary: 'worker done',
        durationMs: 10
      })

      const assignEvents: string[] = []
      bus.on('task.assign', () => assignEvents.push('assigned'))

      manager.registerWorker(worker)
      await manager.delegateToWorker('worker1', makeTask(), makeContext())

      expect(assignEvents).toHaveLength(1)
      expect(executeSpy).toHaveBeenCalledTimes(1)
    })

    it('should emit task.report after worker.execute resolves', async () => {
      const manager = new ManagerAgent(makeConfig('manager1'), bus, { directorName: 'director1' })
      const worker = makeWorker(bus, 'worker1', 'manager1')
      vi.spyOn(worker, 'execute').mockResolvedValue({
        taskId: 'task-1',
        agentName: 'worker1',
        status: 'completed',
        output: 'done',
        summary: 'worker done',
        durationMs: 10
      })

      const reportEvents: string[] = []
      bus.on('task.report', () => reportEvents.push('reported'))

      manager.registerWorker(worker)
      await manager.delegateToWorker('worker1', makeTask(), makeContext())

      expect(reportEvents).toHaveLength(1)
    })

    it('should return the result from worker.execute', async () => {
      const manager = new ManagerAgent(makeConfig('manager1'), bus, { directorName: 'director1' })
      const worker = makeWorker(bus, 'worker1', 'manager1')
      const expectedResult = {
        taskId: 'task-1',
        agentName: 'worker1',
        status: 'completed' as const,
        output: 'worker output',
        summary: 'worker done',
        durationMs: 42
      }
      vi.spyOn(worker, 'execute').mockResolvedValue(expectedResult)

      manager.registerWorker(worker)
      const result = await manager.delegateToWorker('worker1', makeTask(), makeContext())

      expect(result).toEqual(expectedResult)
    })

    it('should set source and target on task.assign event', async () => {
      const manager = new ManagerAgent(makeConfig('manager1'), bus, { directorName: 'director1' })
      const worker = makeWorker(bus, 'worker1', 'manager1')
      vi.spyOn(worker, 'execute').mockResolvedValue({
        taskId: 'task-1',
        agentName: 'worker1',
        status: 'completed',
        output: 'done',
        summary: 'done',
        durationMs: 0
      })

      const capturedEvents: any[] = []
      bus.on('task.assign', (e) => capturedEvents.push(e))

      manager.registerWorker(worker)
      await manager.delegateToWorker('worker1', makeTask(), makeContext())

      expect(capturedEvents[0].source).toBe('manager1')
      expect(capturedEvents[0].target).toBe('worker1')
    })

    it('should set source and target on task.report event', async () => {
      const manager = new ManagerAgent(makeConfig('manager1'), bus, { directorName: 'director1' })
      const worker = makeWorker(bus, 'worker1', 'manager1')
      vi.spyOn(worker, 'execute').mockResolvedValue({
        taskId: 'task-1',
        agentName: 'worker1',
        status: 'completed',
        output: 'done',
        summary: 'done',
        durationMs: 0
      })

      const capturedEvents: any[] = []
      bus.on('task.report', (e) => capturedEvents.push(e))

      manager.registerWorker(worker)
      await manager.delegateToWorker('worker1', makeTask(), makeContext())

      expect(capturedEvents[0].source).toBe('worker1')
      expect(capturedEvents[0].target).toBe('manager1')
    })
  })

  describe('executeSelfOrDelegate', () => {
    it('should fall back to self.execute when no workers are registered', async () => {
      const manager = new ManagerAgent(makeConfig('manager1'), bus, { directorName: 'director1' })
      const context = makeContext()
      const task = makeTask()

      const result = await manager.executeSelfOrDelegate(task, context)

      expect(result.status).toBe('completed')
      expect(result.agentName).toBe('manager1')
    })

    it('should delegate to first available worker when workers exist', async () => {
      const manager = new ManagerAgent(makeConfig('manager1'), bus, { directorName: 'director1' })
      const worker = makeWorker(bus, 'worker1', 'manager1')
      const expectedResult = {
        taskId: 'task-1',
        agentName: 'worker1',
        status: 'completed' as const,
        output: 'worker did it',
        summary: 'worker done',
        durationMs: 5
      }
      vi.spyOn(worker, 'execute').mockResolvedValue(expectedResult)

      manager.registerWorker(worker)
      const result = await manager.executeSelfOrDelegate(makeTask(), makeContext())

      expect(result).toEqual(expectedResult)
    })
  })

  describe('requestCollaboration', () => {
    it('should emit collab.request event', async () => {
      const manager = new ManagerAgent(makeConfig('manager1'), bus, { directorName: 'director1' })

      const capturedEvents: any[] = []
      bus.on('collab.request', (e) => capturedEvents.push(e))

      // Simulate a response after a short delay
      setTimeout(() => {
        bus.emit({
          type: 'collab.response',
          agentName: 'peer1',
          taskId: '',
          source: 'peer1',
          target: 'manager1',
          data: { collabId: capturedEvents[0]?.data?.collabId, result: 'collab result' },
          timestamp: Date.now()
        })
      }, 10)

      await manager.requestCollaboration('peer1', { type: 'help', payload: { question: 'x' } })

      expect(capturedEvents).toHaveLength(1)
      expect(capturedEvents[0].source).toBe('manager1')
      expect(capturedEvents[0].target).toBe('peer1')
    })

    it('should resolve with the response payload', async () => {
      const manager = new ManagerAgent(makeConfig('manager1'), bus, { directorName: 'director1' })

      let capturedCollabId: string | undefined
      bus.on('collab.request', (e: any) => {
        capturedCollabId = e.data?.collabId
        setTimeout(() => {
          bus.emit({
            type: 'collab.response',
            agentName: 'peer1',
            taskId: '',
            source: 'peer1',
            target: 'manager1',
            data: { collabId: capturedCollabId, result: 'the answer' },
            timestamp: Date.now()
          })
        }, 10)
      })

      const result = await manager.requestCollaboration('peer1', { type: 'query', payload: {} })
      expect(result).toEqual({ collabId: capturedCollabId, result: 'the answer' })
    })

    it('should ignore collab.response with mismatched collabId', async () => {
      const manager = new ManagerAgent(makeConfig('manager1'), bus, { directorName: 'director1' })

      let capturedCollabId: string | undefined
      bus.on('collab.request', (e: any) => {
        capturedCollabId = e.data?.collabId
        // First send wrong collabId, then send correct one
        setTimeout(() => {
          bus.emit({
            type: 'collab.response',
            agentName: 'peer1',
            taskId: '',
            data: { collabId: 'wrong-id', result: 'wrong result' },
            timestamp: Date.now()
          })
          setTimeout(() => {
            bus.emit({
              type: 'collab.response',
              agentName: 'peer1',
              taskId: '',
              data: { collabId: capturedCollabId, result: 'correct result' },
              timestamp: Date.now()
            })
          }, 10)
        }, 10)
      })

      const result: any = await manager.requestCollaboration('peer1', { type: 'query', payload: {} })
      expect(result.result).toBe('correct result')
    })

    it('should reject after timeout', async () => {
      const manager = new ManagerAgent(makeConfig('manager1'), bus, { directorName: 'director1' })

      await expect(
        manager.requestCollaboration('peer1', { type: 'slow', payload: {} }, 50)
      ).rejects.toThrow(/timed out|timeout/i)
    })

    it('should clean up the listener after resolve (no memory leak)', async () => {
      const manager = new ManagerAgent(makeConfig('manager1'), bus, { directorName: 'director1' })

      bus.on('collab.request', (e: any) => {
        const collabId = e.data?.collabId
        setTimeout(() => {
          bus.emit({
            type: 'collab.response',
            agentName: 'peer1',
            taskId: '',
            data: { collabId, result: 'done' },
            timestamp: Date.now()
          })
        }, 5)
      })

      const listenersBefore = bus.getListenerCount()
      await manager.requestCollaboration('peer1', { type: 'query', payload: {} })
      const listenersAfter = bus.getListenerCount()

      // Listener count should not grow (cleaned up after resolve)
      expect(listenersAfter).toBeLessThanOrEqual(listenersBefore + 1)
    })

    it('should clean up the listener after timeout (no memory leak)', async () => {
      const manager = new ManagerAgent(makeConfig('manager1'), bus, { directorName: 'director1' })

      const listenersBefore = bus.getListenerCount()
      await expect(
        manager.requestCollaboration('peer1', { type: 'slow', payload: {} }, 30)
      ).rejects.toThrow()
      const listenersAfter = bus.getListenerCount()

      expect(listenersAfter).toBeLessThanOrEqual(listenersBefore + 1)
    })
  })

  describe('inheritance', () => {
    it('should extend BaseAgent and inherit execute', async () => {
      const manager = new ManagerAgent(makeConfig('manager1'), bus, { directorName: 'director1' })
      const context = makeContext()
      const task = makeTask()

      const result = await manager.execute(task, context)
      expect(result.status).toBe('completed')
      expect(result.taskId).toBe(task.id)
    })

    it('bus events should fire when manager.execute is called', async () => {
      const manager = new ManagerAgent(makeConfig('manager1'), bus, { directorName: 'director1' })
      const events: string[] = []
      bus.on('task.started', () => events.push('started'))
      bus.on('task.completed', () => events.push('completed'))

      await manager.execute(makeTask(), makeContext())
      expect(events).toEqual(['started', 'completed'])
    })
  })
})
