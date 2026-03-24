/**
 * Integration tests: full 3-layer agent hierarchy (Director → Manager → Worker).
 *
 * These tests verify:
 * 1. Full hierarchy creation and topology registration
 * 2. Event propagation from director down to manager (onFromSuperior)
 * 3. Peer collaboration events between managers (onFromPeer)
 * 4. Broadcast.cancel reaches all agents
 * 5. Worker delegation flow (task.assign / task.report events)
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

// Mock electron – not available in Node test environment
vi.mock('electron', () => ({
  BrowserWindow: { getAllWindows: () => [] }
}))

import { DirectorAgent } from '../../src/main/agent/DirectorAgent'
import { ManagerAgent } from '../../src/main/agent/ManagerAgent'
import { WorkerAgent } from '../../src/main/agent/WorkerAgent'
import { AgentBus } from '../../src/main/agent/AgentBus'

// Builtin managers
import { DevManager } from '../../src/main/agent/builtin/managers/DevManager'
import { ResearchManager } from '../../src/main/agent/builtin/managers/ResearchManager'
import { ContentManager } from '../../src/main/agent/builtin/managers/ContentManager'
import { DataManager } from '../../src/main/agent/builtin/managers/DataManager'

// Builtin workers
import { CodingAgent } from '../../src/main/agent/builtin/CodingAgent'
import { ResearchAgent } from '../../src/main/agent/builtin/ResearchAgent'
import { FileAgent } from '../../src/main/agent/builtin/FileAgent'
import { SummaryAgent } from '../../src/main/agent/builtin/SummaryAgent'

import type { AgentEvent, AgentContext, AgentTask, AgentTaskResult } from '../../src/main/agent/types'
import type { LLMClient } from '../../src/main/llm/types'

// ── Helpers ──────────────────────────────────────────────────────────────────

function makeLLMClient(content = 'ok'): LLMClient {
  return {
    provider: 'mock',
    chat: vi.fn().mockResolvedValue({
      content,
      model: 'mock',
      usage: { promptTokens: 5, completionTokens: 5 },
      finishReason: 'stop'
    }),
    chatStream: vi.fn()
  }
}

function makeContext(overrides: Partial<AgentContext> = {}): AgentContext {
  return {
    userId: 'u1',
    workspaceId: 'ws1',
    conversationId: 'c1',
    llmClient: makeLLMClient(),
    memories: [],
    ...overrides
  }
}

function makeTask(id = 'task-1', description = 'test task'): AgentTask {
  return {
    id,
    type: 'test',
    description,
    input: {},
    priority: 5,
    abortController: new AbortController()
  }
}

/**
 * Build the full 3-layer hierarchy used by several tests:
 *   DirectorAgent
 *     ├── DevManager      → CodingAgent, FileAgent
 *     ├── ResearchManager → ResearchAgent, SummaryAgent
 *     ├── ContentManager  (no workers)
 *     └── DataManager     (no workers)
 */
function buildFullHierarchy() {
  const routerClient = makeLLMClient()
  const executorClient = makeLLMClient()
  const director = new DirectorAgent('u1', routerClient, executorClient)
  const bus = director.bus

  const devMgr = new DevManager(bus)
  const researchMgr = new ResearchManager(bus)
  const contentMgr = new ContentManager(bus)
  const dataMgr = new DataManager(bus)

  const codingWorker = new CodingAgent(bus)
  const fileWorker = new FileAgent(bus)
  const researchWorker = new ResearchAgent(bus)
  const summaryWorker = new SummaryAgent(bus)

  devMgr.registerWorker(codingWorker)
  devMgr.registerWorker(fileWorker)
  researchMgr.registerWorker(researchWorker)
  researchMgr.registerWorker(summaryWorker)

  director.registerManager(devMgr)
  director.registerManager(researchMgr)
  director.registerManager(contentMgr)
  director.registerManager(dataMgr)

  director.registerHierarchy()

  return { director, bus, devMgr, researchMgr, contentMgr, dataMgr,
    codingWorker, fileWorker, researchWorker, summaryWorker }
}

// ── Tests ─────────────────────────────────────────────────────────────────────

describe('Integration: 3-layer agent hierarchy', () => {
  let director: DirectorAgent
  let bus: AgentBus

  afterEach(() => {
    director?.dispose()
  })

  // ── 1. Full 3-layer hierarchy creation ─────────────────────────────────────

  describe('Test 1: full hierarchy creation and topology', () => {
    beforeEach(() => {
      ;({ director, bus } = buildFullHierarchy())
    })

    it('director should have 4 managers', () => {
      expect(director.listManagers()).toHaveLength(4)
    })

    it('directors relation is registered with correct layer', () => {
      const rel = bus.getRelation('director-u1')
      expect(rel).toBeDefined()
      expect(rel!.layer).toBe('director')
    })

    it('director relation lists all 4 manager names as subordinates', () => {
      const rel = bus.getRelation('director-u1')
      expect(rel!.subordinates).toContain('dev_mgr')
      expect(rel!.subordinates).toContain('research_mgr')
      expect(rel!.subordinates).toContain('content_mgr')
      expect(rel!.subordinates).toContain('data_mgr')
      expect(rel!.subordinates).toHaveLength(4)
    })

    it('each manager relation has director as superior', () => {
      for (const name of ['dev_mgr', 'research_mgr', 'content_mgr', 'data_mgr']) {
        const rel = bus.getRelation(name)
        expect(rel).toBeDefined()
        expect(rel!.superior).toBe('director-u1')
        expect(rel!.layer).toBe('manager')
      }
    })

    it('dev_mgr lists coding and file workers as subordinates', () => {
      const rel = bus.getRelation('dev_mgr')
      expect(rel!.subordinates).toContain('coding')
      expect(rel!.subordinates).toContain('file')
    })

    it('research_mgr lists research and summary workers as subordinates', () => {
      const rel = bus.getRelation('research_mgr')
      expect(rel!.subordinates).toContain('research')
      expect(rel!.subordinates).toContain('summary')
    })

    it('worker relations have correct layer and superior', () => {
      const codingRel = bus.getRelation('coding')
      expect(codingRel).toBeDefined()
      expect(codingRel!.layer).toBe('worker')
      expect(codingRel!.superior).toBe('dev_mgr')

      const fileRel = bus.getRelation('file')
      expect(fileRel).toBeDefined()
      expect(fileRel!.layer).toBe('worker')
      expect(fileRel!.superior).toBe('dev_mgr')

      const researchRel = bus.getRelation('research')
      expect(researchRel).toBeDefined()
      expect(researchRel!.layer).toBe('worker')
      expect(researchRel!.superior).toBe('research_mgr')

      const summaryRel = bus.getRelation('summary')
      expect(summaryRel).toBeDefined()
      expect(summaryRel!.layer).toBe('worker')
      expect(summaryRel!.superior).toBe('research_mgr')
    })

    it('each manager lists its 3 peers', () => {
      const devRel = bus.getRelation('dev_mgr')
      expect(devRel!.peers).toContain('research_mgr')
      expect(devRel!.peers).toContain('content_mgr')
      expect(devRel!.peers).toContain('data_mgr')
      expect(devRel!.peers).not.toContain('dev_mgr')
    })

    it('workers within dev_mgr list each other as peers', () => {
      const codingRel = bus.getRelation('coding')
      expect(codingRel!.peers).toContain('file')
      expect(codingRel!.peers).not.toContain('coding')
    })
  })

  // ── 2. Event propagation: director → manager (onFromSuperior) ─────────────

  describe('Test 2: event propagation from director to manager via onFromSuperior', () => {
    beforeEach(() => {
      ;({ director, bus } = buildFullHierarchy())
    })

    it('dev_mgr receives event emitted by director via onFromSuperior', async () => {
      const received: AgentEvent[] = []

      bus.onFromSuperior('dev_mgr', (event) => {
        received.push(event)
      })

      bus.emit({
        type: 'broadcast.context',
        agentName: 'director-u1',
        taskId: 't1',
        source: 'director-u1',
        data: { info: 'context update' },
        timestamp: Date.now()
      })

      // onFromSuperior fires synchronously via EventEmitter
      expect(received).toHaveLength(1)
      expect(received[0].source).toBe('director-u1')
      expect(received[0].type).toBe('broadcast.context')
    })

    it('dev_mgr does NOT receive events emitted by a peer (not its superior)', () => {
      const received: AgentEvent[] = []

      bus.onFromSuperior('dev_mgr', (event) => {
        received.push(event)
      })

      // Emit from research_mgr (a peer, not superior)
      bus.emit({
        type: 'broadcast.context',
        agentName: 'research_mgr',
        taskId: 't2',
        source: 'research_mgr',
        data: {},
        timestamp: Date.now()
      })

      expect(received).toHaveLength(0)
    })

    it('multiple managers can all subscribe to onFromSuperior independently', () => {
      const devReceived: AgentEvent[] = []
      const researchReceived: AgentEvent[] = []

      bus.onFromSuperior('dev_mgr', (e) => devReceived.push(e))
      bus.onFromSuperior('research_mgr', (e) => researchReceived.push(e))

      bus.emit({
        type: 'task.started',
        agentName: 'director-u1',
        taskId: 't3',
        source: 'director-u1',
        data: {},
        timestamp: Date.now()
      })

      expect(devReceived).toHaveLength(1)
      expect(researchReceived).toHaveLength(1)
    })
  })

  // ── 3. Manager peer collaboration events (onFromPeer) ─────────────────────

  describe('Test 3: manager peer collaboration events', () => {
    beforeEach(() => {
      ;({ director, bus } = buildFullHierarchy())
    })

    it('dev_mgr receives collab.request emitted by research_mgr via onFromPeer', () => {
      const received: AgentEvent[] = []

      bus.onFromPeer('dev_mgr', (event) => {
        received.push(event)
      })

      bus.emit({
        type: 'collab.request',
        agentName: 'research_mgr',
        taskId: 'collab-1',
        source: 'research_mgr',
        target: 'dev_mgr',
        data: { collabId: 'c1', request: { type: 'code_review', payload: {} } },
        timestamp: Date.now()
      })

      expect(received).toHaveLength(1)
      expect(received[0].source).toBe('research_mgr')
      expect(received[0].type).toBe('collab.request')
    })

    it('dev_mgr does NOT receive events from its own subordinate via onFromPeer', () => {
      const received: AgentEvent[] = []

      bus.onFromPeer('dev_mgr', (event) => {
        received.push(event)
      })

      // coding is a subordinate of dev_mgr, not a peer
      bus.emit({
        type: 'task.report',
        agentName: 'coding',
        taskId: 't5',
        source: 'coding',
        data: {},
        timestamp: Date.now()
      })

      expect(received).toHaveLength(0)
    })

    it('dev_mgr does NOT receive events from its superior via onFromPeer', () => {
      const received: AgentEvent[] = []

      bus.onFromPeer('dev_mgr', (event) => {
        received.push(event)
      })

      bus.emit({
        type: 'broadcast.context',
        agentName: 'director-u1',
        taskId: 't6',
        source: 'director-u1',
        data: {},
        timestamp: Date.now()
      })

      expect(received).toHaveLength(0)
    })

    it('all 3 peers of dev_mgr can each trigger onFromPeer for dev_mgr', () => {
      const received: AgentEvent[] = []
      bus.onFromPeer('dev_mgr', (e) => received.push(e))

      for (const peerName of ['research_mgr', 'content_mgr', 'data_mgr']) {
        bus.emit({
          type: 'collab.request',
          agentName: peerName,
          taskId: `peer-${peerName}`,
          source: peerName,
          data: {},
          timestamp: Date.now()
        })
      }

      expect(received).toHaveLength(3)
    })
  })

  // ── 4. Broadcast reaches all agents ───────────────────────────────────────

  describe('Test 4: broadcast.cancel reaches all registered listeners', () => {
    beforeEach(() => {
      ;({ director, bus } = buildFullHierarchy())
    })

    it('bus.broadcast emits to wildcard "*" listener', () => {
      const received: AgentEvent[] = []
      bus.on('*', (event) => {
        if (event.type === 'broadcast.cancel') {
          received.push(event)
        }
      })

      bus.broadcast('broadcast.cancel', { reason: 'user requested stop' })

      expect(received).toHaveLength(1)
      expect(received[0].type).toBe('broadcast.cancel')
      expect(received[0].target).toBe('*')
    })

    it('multiple independent listeners all receive broadcast.cancel', () => {
      const counts = { mgr1: 0, mgr2: 0, worker1: 0 }

      bus.on('*', (event) => {
        if (event.type === 'broadcast.cancel') counts.mgr1++
      })
      bus.on('*', (event) => {
        if (event.type === 'broadcast.cancel') counts.mgr2++
      })
      bus.on('*', (event) => {
        if (event.type === 'broadcast.cancel') counts.worker1++
      })

      bus.broadcast('broadcast.cancel', { reason: 'shutdown' })

      expect(counts.mgr1).toBe(1)
      expect(counts.mgr2).toBe(1)
      expect(counts.worker1).toBe(1)
    })

    it('broadcast.cancel event has agentName="bus" and target="*"', () => {
      let captured: AgentEvent | null = null
      bus.on('broadcast.cancel', (event) => { captured = event })

      bus.broadcast('broadcast.cancel', { reason: 'test' })

      expect(captured).not.toBeNull()
      expect(captured!.agentName).toBe('bus')
      expect(captured!.target).toBe('*')
    })

    it('onFromSuperior listeners for managers fire on broadcast emitted by director', () => {
      // Verify the full propagation path: director emits → all managers' onFromSuperior see it
      const managerHits: string[] = []

      for (const mgrName of ['dev_mgr', 'research_mgr', 'content_mgr', 'data_mgr']) {
        const name = mgrName
        bus.onFromSuperior(name, (event) => {
          if (event.type === 'broadcast.cancel') {
            managerHits.push(name)
          }
        })
      }

      // Director emits with source=director-u1
      bus.emit({
        type: 'broadcast.cancel',
        agentName: 'director-u1',
        taskId: '',
        source: 'director-u1',
        data: { reason: 'all stop' },
        timestamp: Date.now()
      })

      // All 4 managers should have received it
      expect(managerHits).toHaveLength(4)
      expect(managerHits).toContain('dev_mgr')
      expect(managerHits).toContain('research_mgr')
      expect(managerHits).toContain('content_mgr')
      expect(managerHits).toContain('data_mgr')
    })
  })

  // ── 5. Worker delegation flow (task.assign / task.report) ─────────────────

  describe('Test 5: worker delegation flow emits task.assign and task.report', () => {
    let devMgr: DevManager
    let codingWorker: CodingAgent
    let context: AgentContext

    beforeEach(() => {
      ;({ director, bus, devMgr, codingWorker } = buildFullHierarchy())

      context = makeContext({
        llmClient: makeLLMClient('function implemented'),
        abortSignal: new AbortController().signal
      })
    })

    it('delegateToWorker emits task.assign before execution', async () => {
      const assignEvents: AgentEvent[] = []
      bus.on('task.assign', (event) => assignEvents.push(event))

      // Mock the worker's execute method to avoid LLM calls
      vi.spyOn(codingWorker, 'execute').mockResolvedValue({
        taskId: 'task-1',
        agentName: 'coding',
        status: 'completed',
        output: 'code written',
        summary: 'done',
        durationMs: 10
      })

      await devMgr.delegateToWorker('coding', makeTask('task-1'), context)

      expect(assignEvents).toHaveLength(1)
      expect(assignEvents[0].type).toBe('task.assign')
      expect(assignEvents[0].source).toBe('dev_mgr')
      expect(assignEvents[0].target).toBe('coding')
      expect(assignEvents[0].taskId).toBe('task-1')
    })

    it('delegateToWorker emits task.report after execution', async () => {
      const reportEvents: AgentEvent[] = []
      bus.on('task.report', (event) => reportEvents.push(event))

      const mockResult: AgentTaskResult = {
        taskId: 'task-2',
        agentName: 'coding',
        status: 'completed',
        output: 'code written',
        summary: 'done',
        durationMs: 20
      }
      vi.spyOn(codingWorker, 'execute').mockResolvedValue(mockResult)

      await devMgr.delegateToWorker('coding', makeTask('task-2'), context)

      expect(reportEvents).toHaveLength(1)
      expect(reportEvents[0].type).toBe('task.report')
      expect(reportEvents[0].source).toBe('coding')
      expect(reportEvents[0].target).toBe('dev_mgr')
      expect(reportEvents[0].taskId).toBe('task-2')
    })

    it('task.assign emitted before task.report (ordering)', async () => {
      const eventOrder: string[] = []
      bus.on('task.assign', () => eventOrder.push('assign'))
      bus.on('task.report', () => eventOrder.push('report'))

      vi.spyOn(codingWorker, 'execute').mockResolvedValue({
        taskId: 'task-3',
        agentName: 'coding',
        status: 'completed',
        output: 'ok',
        summary: 'done',
        durationMs: 5
      })

      await devMgr.delegateToWorker('coding', makeTask('task-3'), context)

      expect(eventOrder).toEqual(['assign', 'report'])
    })

    it('delegateToWorker returns the worker result', async () => {
      const expectedResult: AgentTaskResult = {
        taskId: 'task-4',
        agentName: 'coding',
        status: 'completed',
        output: 'implementation done',
        summary: 'coding complete',
        durationMs: 15
      }
      vi.spyOn(codingWorker, 'execute').mockResolvedValue(expectedResult)

      const result = await devMgr.delegateToWorker('coding', makeTask('task-4'), context)

      expect(result).toEqual(expectedResult)
    })

    it('delegateToWorker throws when worker name not found', async () => {
      await expect(
        devMgr.delegateToWorker('nonexistent_worker', makeTask('task-5'), context)
      ).rejects.toThrow('Worker not found: nonexistent_worker')
    })

    it('task.assign event data contains the task object', async () => {
      const assignEvents: AgentEvent[] = []
      bus.on('task.assign', (event) => assignEvents.push(event))

      vi.spyOn(codingWorker, 'execute').mockResolvedValue({
        taskId: 'task-6',
        agentName: 'coding',
        status: 'completed',
        output: 'ok',
        summary: 'done',
        durationMs: 0
      })

      const task = makeTask('task-6', 'implement feature X')
      await devMgr.delegateToWorker('coding', task, context)

      const eventData = assignEvents[0].data as { task: AgentTask }
      expect(eventData.task).toBeDefined()
      expect(eventData.task.id).toBe('task-6')
      expect(eventData.task.description).toBe('implement feature X')
    })

    it('task.report event data contains the result object', async () => {
      const reportEvents: AgentEvent[] = []
      bus.on('task.report', (event) => reportEvents.push(event))

      const mockResult: AgentTaskResult = {
        taskId: 'task-7',
        agentName: 'coding',
        status: 'completed',
        output: 'feature implemented',
        summary: 'done',
        durationMs: 25
      }
      vi.spyOn(codingWorker, 'execute').mockResolvedValue(mockResult)

      await devMgr.delegateToWorker('coding', makeTask('task-7'), context)

      const eventData = reportEvents[0].data as { result: AgentTaskResult }
      expect(eventData.result).toBeDefined()
      expect(eventData.result.output).toBe('feature implemented')
      expect(eventData.result.status).toBe('completed')
    })
  })
})
