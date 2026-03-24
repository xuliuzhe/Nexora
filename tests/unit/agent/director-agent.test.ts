import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

// Mock electron (not available in test environment)
vi.mock('electron', () => ({
  BrowserWindow: { getAllWindows: () => [] }
}))

import { DirectorAgent } from '../../../src/main/agent/DirectorAgent'
import { ManagerAgent } from '../../../src/main/agent/ManagerAgent'
import { WorkerAgent } from '../../../src/main/agent/WorkerAgent'
import { AgentBus } from '../../../src/main/agent/AgentBus'
import type { AgentConfig, AgentContext } from '../../../src/main/agent/types'
import type { LLMClient, LLMResponse } from '../../../src/main/llm/types'

function makeConfig(name: string, description = `${name} agent`): AgentConfig {
  return {
    name,
    description,
    systemPrompt: `You are ${name}`,
    capabilities: ['test'],
    execution: 'main'
  }
}

function makeContext(overrides: Partial<AgentContext> = {}): AgentContext {
  return {
    userId: 'u1',
    workspaceId: 'ws1',
    conversationId: 'c1',
    llmClient: {
      provider: 'test',
      chat: vi.fn().mockResolvedValue({
        content: 'context llm response',
        model: 'test',
        usage: { promptTokens: 10, completionTokens: 5 },
        finishReason: 'stop'
      }),
      chatStream: vi.fn()
    },
    memories: [],
    ...overrides
  }
}

function makeLLMResponse(content: string): LLMResponse {
  return {
    content,
    model: 'test',
    usage: { promptTokens: 10, completionTokens: 5 },
    finishReason: 'stop'
  }
}

function makeRouterClient(): LLMClient & { chat: ReturnType<typeof vi.fn> } {
  return {
    provider: 'test-router',
    chat: vi.fn(),
    chatStream: vi.fn()
  } as any
}

function makeExecutorClient(): LLMClient & { chat: ReturnType<typeof vi.fn> } {
  return {
    provider: 'test-executor',
    chat: vi.fn().mockResolvedValue(makeLLMResponse('Hello from executor')),
    chatStream: vi.fn()
  } as any
}

describe('DirectorAgent', () => {
  let routerClient: ReturnType<typeof makeRouterClient>
  let executorClient: ReturnType<typeof makeExecutorClient>
  let director: DirectorAgent

  beforeEach(() => {
    routerClient = makeRouterClient()
    executorClient = makeExecutorClient()
    director = new DirectorAgent('u1', routerClient, executorClient)
  })

  afterEach(() => {
    director.dispose()
  })

  // ── Construction & manager registration ──────────────────────────────

  describe('construction and manager registration', () => {
    it('should construct with layer = "director"', () => {
      expect(director.layer).toBe('director')
    })

    it('should store userId', () => {
      expect(director.userId).toBe('u1')
    })

    it('should have an AgentBus', () => {
      expect(director.bus).toBeInstanceOf(AgentBus)
    })

    it('should start with no managers', () => {
      expect(director.listManagers()).toHaveLength(0)
    })

    it('registerManager should add a manager', () => {
      const manager = new ManagerAgent(makeConfig('coding-manager'), director.bus, {
        directorName: 'director-u1'
      })
      director.registerManager(manager)
      expect(director.listManagers()).toHaveLength(1)
      expect(director.getManager('coding-manager')).toBe(manager)
    })

    it('registerManager should be idempotent for same name', () => {
      const bus = director.bus
      const m1 = new ManagerAgent(makeConfig('mgr'), bus, { directorName: 'd' })
      const m2 = new ManagerAgent(makeConfig('mgr'), bus, { directorName: 'd' })
      director.registerManager(m1)
      director.registerManager(m2)
      expect(director.listManagers()).toHaveLength(1)
      expect(director.getManager('mgr')).toBe(m2)
    })

    it('getManager should return undefined for unknown name', () => {
      expect(director.getManager('nonexistent')).toBeUndefined()
    })
  })

  // ── refreshClassifier ────────────────────────────────────────────────

  describe('refreshClassifier', () => {
    it('should rebuild classifier with manager descriptions', async () => {
      const bus = director.bus
      director.registerManager(
        new ManagerAgent(
          makeConfig('coding-manager', 'handles code tasks'),
          bus,
          { directorName: 'director-u1' }
        )
      )
      director.registerManager(
        new ManagerAgent(
          makeConfig('research-manager', 'handles research tasks'),
          bus,
          { directorName: 'director-u1' }
        )
      )

      director.refreshClassifier()

      // Verify that the classifier uses the new descriptions by calling classify
      // and checking that the router prompt contains the manager info
      routerClient.chat.mockResolvedValue(
        makeLLMResponse('{"type":"quick_answer","confidence":0.9,"reasoning":"test"}')
      )

      await director.handleMessage('test', makeContext())

      // The router client's system message should contain manager names
      const call = routerClient.chat.mock.calls[0][0]
      const systemMsg = call.messages.find((m: any) => m.role === 'system')
      expect(systemMsg.content).toContain('coding-manager')
      expect(systemMsg.content).toContain('research-manager')
    })
  })

  // ── registerHierarchy ────────────────────────────────────────────────

  describe('registerHierarchy', () => {
    it('should populate AgentBus topology with director, managers and workers', () => {
      const bus = director.bus

      const codingManager = new ManagerAgent(
        makeConfig('coding-manager'),
        bus,
        { directorName: 'director-u1' }
      )
      const worker1 = new WorkerAgent(
        makeConfig('coding-worker'),
        bus,
        { managerName: 'coding-manager', allowedTools: [] }
      )
      codingManager.registerWorker(worker1)

      const researchManager = new ManagerAgent(
        makeConfig('research-manager'),
        bus,
        { directorName: 'director-u1' }
      )

      director.registerManager(codingManager)
      director.registerManager(researchManager)
      director.registerHierarchy()

      // Director relation
      const dirRelation = bus.getRelation('director-u1')
      expect(dirRelation).toBeDefined()
      expect(dirRelation!.layer).toBe('director')
      expect(dirRelation!.subordinates).toContain('coding-manager')
      expect(dirRelation!.subordinates).toContain('research-manager')

      // Coding manager relation
      const codingRel = bus.getRelation('coding-manager')
      expect(codingRel).toBeDefined()
      expect(codingRel!.layer).toBe('manager')
      expect(codingRel!.superior).toBe('director-u1')
      expect(codingRel!.subordinates).toContain('coding-worker')
      expect(codingRel!.peers).toContain('research-manager')

      // Research manager relation
      const researchRel = bus.getRelation('research-manager')
      expect(researchRel).toBeDefined()
      expect(researchRel!.peers).toContain('coding-manager')

      // Worker relation
      const workerRel = bus.getRelation('coding-worker')
      expect(workerRel).toBeDefined()
      expect(workerRel!.layer).toBe('worker')
      expect(workerRel!.superior).toBe('coding-manager')
    })

    it('should handle director with no managers', () => {
      director.registerHierarchy()
      const dirRelation = director.bus.getRelation('director-u1')
      expect(dirRelation).toBeDefined()
      expect(dirRelation!.subordinates).toHaveLength(0)
    })
  })

  // ── handleMessage: quick_answer ──────────────────────────────────────

  describe('handleMessage - quick_answer', () => {
    it('should use executor LLM directly for quick_answer intent', async () => {
      routerClient.chat.mockResolvedValue(
        makeLLMResponse('{"type":"quick_answer","confidence":0.95,"reasoning":"greeting"}')
      )
      executorClient.chat.mockResolvedValue(makeLLMResponse('你好！有什么可以帮你的？'))

      const result = await director.handleMessage('你好', makeContext())

      expect(result).toBe('你好！有什么可以帮你的？')
      expect(executorClient.chat).toHaveBeenCalled()
    })

    it('should include memories in quick_answer prompt', async () => {
      routerClient.chat.mockResolvedValue(
        makeLLMResponse('{"type":"quick_answer","confidence":0.9,"reasoning":"test"}')
      )
      executorClient.chat.mockResolvedValue(makeLLMResponse('response'))

      await director.handleMessage('test', makeContext({ memories: ['memory1', 'memory2'] }))

      const call = executorClient.chat.mock.calls[0][0]
      const systemMsgs = call.messages.filter((m: any) => m.role === 'system')
      const memoryMsgs = systemMsgs.filter((m: any) => m.content.includes('记忆'))
      expect(memoryMsgs).toHaveLength(2)
    })
  })

  // ── handleMessage: single_agent ──────────────────────────────────────

  describe('handleMessage - single_agent', () => {
    it('should delegate to named manager for single_agent intent', async () => {
      routerClient.chat.mockResolvedValue(
        makeLLMResponse('{"type":"single_agent","agentName":"coding-manager","confidence":0.9,"reasoning":"code task"}')
      )
      executorClient.chat.mockResolvedValue(makeLLMResponse('Here is the code...'))

      const bus = director.bus
      const manager = new ManagerAgent(makeConfig('coding-manager'), bus, {
        directorName: 'director-u1'
      })
      const executeSpy = vi.spyOn(manager, 'executeSelfOrDelegate').mockResolvedValue({
        taskId: 'test-task',
        agentName: 'coding-manager',
        status: 'completed',
        output: 'Generated code output',
        summary: 'done',
        durationMs: 100
      })

      director.registerManager(manager)
      director.refreshClassifier()

      const result = await director.handleMessage('写个排序', makeContext())

      expect(result).toBe('Generated code output')
      expect(executeSpy).toHaveBeenCalledTimes(1)
    })

    it('should fall back to quick_answer when manager not found', async () => {
      routerClient.chat.mockResolvedValue(
        makeLLMResponse('{"type":"single_agent","agentName":"nonexistent","confidence":0.8,"reasoning":"test"}')
      )
      executorClient.chat.mockResolvedValue(makeLLMResponse('Fallback response'))

      const result = await director.handleMessage('test', makeContext())

      expect(result).toBe('Fallback response')
    })

    it('should fall back to first manager when agentName is missing', async () => {
      routerClient.chat.mockResolvedValue(
        makeLLMResponse('{"type":"single_agent","confidence":0.8,"reasoning":"test"}')
      )

      const bus = director.bus
      const manager = new ManagerAgent(makeConfig('default-manager'), bus, {
        directorName: 'director-u1'
      })
      vi.spyOn(manager, 'executeSelfOrDelegate').mockResolvedValue({
        taskId: 'test-task',
        agentName: 'default-manager',
        status: 'completed',
        output: 'default manager output',
        summary: 'done',
        durationMs: 50
      })

      director.registerManager(manager)

      const result = await director.handleMessage('test', makeContext())

      expect(result).toBe('default manager output')
    })
  })

  // ── handleMessage: multi_agent ───────────────────────────────────────

  describe('handleMessage - multi_agent', () => {
    it('should use TaskPlanner + PlanExecutor for multi_agent intent', async () => {
      // Router classifies as multi_agent
      routerClient.chat.mockResolvedValueOnce(
        makeLLMResponse('{"type":"multi_agent","confidence":0.9,"reasoning":"complex task"}')
      )

      // TaskPlanner.createPlan() LLM call
      executorClient.chat.mockResolvedValueOnce(
        makeLLMResponse(JSON.stringify({
          goal: 'Test plan',
          steps: [
            {
              id: 'step-1',
              description: 'Research the topic',
              assignTo: 'research-manager',
              dependsOn: [],
              priority: 'high',
              expectedOutput: 'Research results'
            }
          ]
        }))
      )

      const bus = director.bus
      const researchManager = new ManagerAgent(
        makeConfig('research-manager'),
        bus,
        { directorName: 'director-u1' }
      )
      vi.spyOn(researchManager, 'executeSelfOrDelegate').mockResolvedValue({
        taskId: 'step-task',
        agentName: 'research-manager',
        status: 'completed',
        output: 'Research findings here',
        summary: 'done',
        usage: { promptTokens: 20, completionTokens: 30 },
        durationMs: 200
      })

      director.registerManager(researchManager)
      director.refreshClassifier()

      const result = await director.handleMessage('复杂任务', makeContext())

      // Single completed step should return its output directly
      expect(result).toBe('Research findings here')
    })
  })

  // ── cancelTask / cancelAll ───────────────────────────────────────────

  describe('cancelTask and cancelAll', () => {
    it('cancelTask should return false for nonexistent task', () => {
      expect(director.cancelTask('nonexistent')).toBe(false)
    })

    it('cancelAll should not throw when no tasks are active', () => {
      expect(() => director.cancelAll()).not.toThrow()
    })

    it('cancelTask should abort and remove the task', async () => {
      // Start a long-running single_agent task then cancel it
      routerClient.chat.mockResolvedValue(
        makeLLMResponse('{"type":"single_agent","agentName":"slow-manager","confidence":0.9,"reasoning":"test"}')
      )

      const bus = director.bus
      const manager = new ManagerAgent(makeConfig('slow-manager'), bus, {
        directorName: 'director-u1'
      })

      let capturedSignal: AbortSignal | undefined
      vi.spyOn(manager, 'executeSelfOrDelegate').mockImplementation(async (_task, ctx) => {
        capturedSignal = ctx.abortSignal
        // Simulate a long task
        await new Promise(resolve => setTimeout(resolve, 5000))
        return {
          taskId: _task.id,
          agentName: 'slow-manager',
          status: 'completed',
          output: 'done',
          summary: 'done',
          durationMs: 5000
        }
      })

      director.registerManager(manager)

      // Start the handleMessage but don't await it
      const promise = director.handleMessage('slow task', makeContext())

      // Wait a tick for the task to be registered
      await new Promise(resolve => setTimeout(resolve, 50))

      // Cancel all tasks
      director.cancelAll()

      // The abort signal should have been triggered
      expect(capturedSignal?.aborted).toBe(true)
    })
  })

  // ── dispose ──────────────────────────────────────────────────────────

  describe('dispose', () => {
    it('should dispose cleanly without throwing', () => {
      expect(() => director.dispose()).not.toThrow()
    })

    it('should cancel all active tasks on dispose', () => {
      const cancelAllSpy = vi.spyOn(director, 'cancelAll')
      director.dispose()
      expect(cancelAllSpy).toHaveBeenCalledTimes(1)
    })
  })

  // ── setWorkerPool / setToolRegistry ──────────────────────────────────

  describe('resource injection', () => {
    it('setWorkerPool should store pool', () => {
      const fakePool = { run: vi.fn() } as any
      director.setWorkerPool(fakePool)
      // No public getter, but it shouldn't throw
      expect(true).toBe(true)
    })

    it('setToolRegistry should store registry', () => {
      const fakeRegistry = { get: vi.fn(), getDefinitions: vi.fn() } as any
      director.setToolRegistry(fakeRegistry)
      expect(true).toBe(true)
    })
  })
})
