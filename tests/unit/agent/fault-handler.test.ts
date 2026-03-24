import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { FaultHandler, TimeoutError } from '../../../src/main/agent/FaultHandler'
import { WorkerAgent } from '../../../src/main/agent/WorkerAgent'
import { ManagerAgent } from '../../../src/main/agent/ManagerAgent'
import { PlanExecutor } from '../../../src/main/agent/PlanExecutor'
import { AgentBus } from '../../../src/main/agent/AgentBus'
import type { AgentConfig, AgentContext, AgentTask, AgentTaskResult } from '../../../src/main/agent/types'
import type { TaskPlan, TaskStep, StepResult } from '../../../src/main/agent/TaskPlanner'

// ─────────────────────────────────────────────────────────────────────────────
// Helpers
// ─────────────────────────────────────────────────────────────────────────────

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
  return new WorkerAgent(makeConfig(name), bus, { managerName, allowedTools: [] })
}

function makeSuccessResult(taskId = 'task-1', agentName = 'agent'): AgentTaskResult {
  return {
    taskId,
    agentName,
    status: 'completed',
    output: 'done',
    summary: 'completed',
    durationMs: 10
  }
}

function makeFailResult(taskId = 'task-1', agentName = 'agent'): AgentTaskResult {
  return {
    taskId,
    agentName,
    status: 'failed',
    output: 'failed output',
    summary: 'failed',
    durationMs: 10
  }
}

function makeStep(id: string, dependsOn: string[] = [], assignTo = 'manager1'): TaskStep {
  return {
    id,
    description: `Step ${id}`,
    assignTo,
    dependsOn,
    priority: 'medium',
    expectedOutput: `Output of ${id}`
  }
}

function makeStepResult(stepId: string, status: 'completed' | 'failed' = 'completed'): StepResult {
  return {
    stepId,
    status,
    output: `Output of ${stepId}`,
    agentName: 'manager1',
    durationMs: 10,
    tokenUsage: { prompt: 5, completion: 3 }
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// FaultHandler Tests
// ─────────────────────────────────────────────────────────────────────────────

describe('FaultHandler', () => {
  describe('withTimeout', () => {
    it('resolves normally when fn completes before timeout', async () => {
      const result = await FaultHandler.withTimeout(
        async () => 'success',
        1000
      )
      expect(result).toBe('success')
    })

    it('throws TimeoutError when fn exceeds timeout', async () => {
      await expect(
        FaultHandler.withTimeout(
          () => new Promise(res => setTimeout(res, 200)),
          50
        )
      ).rejects.toThrow(TimeoutError)
    })

    it('TimeoutError message contains timeoutMs', async () => {
      let error: Error | undefined
      try {
        await FaultHandler.withTimeout(
          () => new Promise(res => setTimeout(res, 200)),
          100
        )
      } catch (e) {
        error = e as Error
      }
      expect(error).toBeInstanceOf(TimeoutError)
      expect(error!.message).toContain('100ms')
    })

    it('TimeoutError has name "TimeoutError"', async () => {
      let error: Error | undefined
      try {
        await FaultHandler.withTimeout(
          () => new Promise(res => setTimeout(res, 200)),
          50
        )
      } catch (e) {
        error = e as Error
      }
      expect(error!.name).toBe('TimeoutError')
    })

    it('passes through errors thrown by fn', async () => {
      const customError = new Error('fn error')
      await expect(
        FaultHandler.withTimeout(
          async () => { throw customError },
          1000
        )
      ).rejects.toThrow('fn error')
    })

    it('resolves with the correct value from fn', async () => {
      const result = await FaultHandler.withTimeout(
        async () => 42,
        1000
      )
      expect(result).toBe(42)
    })
  })

  describe('withRetry', () => {
    it('returns result on first success (no retry needed)', async () => {
      const fn = vi.fn().mockResolvedValue('ok')
      const result = await FaultHandler.withRetry(fn, { maxRetries: 2, timeoutMs: 1000 })
      expect(result).toBe('ok')
      expect(fn).toHaveBeenCalledTimes(1)
    })

    it('retries on failure and succeeds on second attempt', async () => {
      const fn = vi.fn()
        .mockRejectedValueOnce(new Error('fail 1'))
        .mockResolvedValueOnce('second attempt ok')

      const result = await FaultHandler.withRetry(fn, { maxRetries: 2, timeoutMs: 1000 })
      expect(result).toBe('second attempt ok')
      expect(fn).toHaveBeenCalledTimes(2)
    })

    it('throws last error when all retries exhausted', async () => {
      const fn = vi.fn()
        .mockRejectedValueOnce(new Error('fail 1'))
        .mockRejectedValueOnce(new Error('fail 2'))
        .mockRejectedValueOnce(new Error('fail 3'))

      await expect(
        FaultHandler.withRetry(fn, { maxRetries: 2, timeoutMs: 1000 })
      ).rejects.toThrow('fail 3')
      // 1 initial + 2 retries = 3 calls
      expect(fn).toHaveBeenCalledTimes(3)
    })

    it('calls onRetry callback with attempt number and error', async () => {
      const onRetry = vi.fn()
      const fn = vi.fn()
        .mockRejectedValueOnce(new Error('first failure'))
        .mockResolvedValueOnce('ok')

      await FaultHandler.withRetry(fn, { maxRetries: 2, timeoutMs: 1000, onRetry })

      expect(onRetry).toHaveBeenCalledTimes(1)
      expect(onRetry).toHaveBeenCalledWith(1, expect.objectContaining({ message: 'first failure' }))
    })

    it('calls onRetry for each retry attempt', async () => {
      const onRetry = vi.fn()
      const fn = vi.fn()
        .mockRejectedValueOnce(new Error('fail 1'))
        .mockRejectedValueOnce(new Error('fail 2'))
        .mockResolvedValueOnce('ok')

      await FaultHandler.withRetry(fn, { maxRetries: 3, timeoutMs: 1000, onRetry })

      expect(onRetry).toHaveBeenCalledTimes(2)
      expect(onRetry).toHaveBeenNthCalledWith(1, 1, expect.objectContaining({ message: 'fail 1' }))
      expect(onRetry).toHaveBeenNthCalledWith(2, 2, expect.objectContaining({ message: 'fail 2' }))
    })

    it('does not call onRetry if fn succeeds on first try', async () => {
      const onRetry = vi.fn()
      const fn = vi.fn().mockResolvedValue('ok')

      await FaultHandler.withRetry(fn, { maxRetries: 2, timeoutMs: 1000, onRetry })

      expect(onRetry).not.toHaveBeenCalled()
    })

    it('does not call onRetry after final failed attempt', async () => {
      const onRetry = vi.fn()
      // maxRetries=1: 1 attempt + 1 retry = 2 total calls, onRetry called once (after first failure)
      const fn = vi.fn()
        .mockRejectedValueOnce(new Error('fail 1'))
        .mockRejectedValueOnce(new Error('fail 2'))

      try {
        await FaultHandler.withRetry(fn, { maxRetries: 1, timeoutMs: 1000, onRetry })
      } catch {
        // expected
      }

      // onRetry called only once (between attempt 1 and 2, but NOT after final failure)
      expect(onRetry).toHaveBeenCalledTimes(1)
    })

    it('wraps non-Error rejections in Error', async () => {
      const fn = vi.fn().mockRejectedValue('string error')

      await expect(
        FaultHandler.withRetry(fn, { maxRetries: 0, timeoutMs: 1000 })
      ).rejects.toThrow('string error')
    })
  })
})

// ─────────────────────────────────────────────────────────────────────────────
// WorkerAgent Fault Tolerance Tests
// ─────────────────────────────────────────────────────────────────────────────

describe('WorkerAgent fault tolerance', () => {
  let bus: AgentBus

  beforeEach(() => {
    bus = new AgentBus()
  })

  afterEach(() => {
    bus.dispose()
  })

  it('timeoutMs defaults to 300_000', () => {
    const worker = makeWorker(bus, 'w1', 'manager1')
    expect(worker.timeoutMs).toBe(300_000)
  })

  it('timeoutMs is configurable via options', () => {
    const worker = new WorkerAgent(makeConfig('w1'), bus, {
      managerName: 'manager1',
      allowedTools: [],
      timeoutMs: 60_000
    })
    expect(worker.timeoutMs).toBe(60_000)
  })

  it('succeeds normally when LLM call succeeds', async () => {
    const worker = makeWorker(bus, 'w1', 'manager1')
    const context = makeContext()
    const result = await worker.execute(makeTask(), context)
    expect(result.status).toBe('completed')
  })

  it('retries up to 2 times on LLM failure', async () => {
    const worker = makeWorker(bus, 'w1', 'manager1')

    // 模拟 LLM 连续失败 3 次
    const llmMock = vi.fn()
      .mockRejectedValueOnce(new Error('LLM error 1'))
      .mockRejectedValueOnce(new Error('LLM error 2'))
      .mockRejectedValueOnce(new Error('LLM error 3'))

    const context = makeContext()
    context.llmClient.chat = llmMock

    // 所有重试耗尽，最终 WorkerAgent.execute 抛出
    await expect(
      worker.execute(makeTask(), context)
    ).rejects.toThrow()

    // 1 initial + 2 retries = 3 calls to llmClient.chat
    expect(llmMock).toHaveBeenCalledTimes(3)
  })

  it('succeeds on second attempt after first LLM failure', async () => {
    const worker = makeWorker(bus, 'w1', 'manager1')

    const llmMock = vi.fn()
      .mockRejectedValueOnce(new Error('transient LLM error'))
      .mockResolvedValueOnce({
        content: 'success',
        model: 'test',
        usage: { promptTokens: 10, completionTokens: 5 },
        finishReason: 'stop'
      })

    const context = makeContext()
    context.llmClient.chat = llmMock

    const result = await worker.execute(makeTask(), context)
    expect(result.status).toBe('completed')
    expect(llmMock).toHaveBeenCalledTimes(2)
  })

  it('throws TimeoutError when execution exceeds timeoutMs', async () => {
    const worker = new WorkerAgent(makeConfig('w1'), bus, {
      managerName: 'manager1',
      allowedTools: [],
      timeoutMs: 50
    })

    // LLM call 永远不返回（模拟超时）
    const context = makeContext()
    context.llmClient.chat = vi.fn().mockImplementation(
      () => new Promise(res => setTimeout(res, 5000))
    )

    await expect(
      worker.execute(makeTask(), context)
    ).rejects.toThrow()
  })
})

// ─────────────────────────────────────────────────────────────────────────────
// ManagerAgent.delegateToWorkerWithFallback Tests
// ─────────────────────────────────────────────────────────────────────────────

describe('ManagerAgent.delegateToWorkerWithFallback', () => {
  let bus: AgentBus

  beforeEach(() => {
    bus = new AgentBus()
  })

  afterEach(() => {
    bus.dispose()
  })

  it('returns result from first worker if it succeeds', async () => {
    const manager = new ManagerAgent(makeConfig('manager1'), bus, { directorName: 'director1' })
    const worker1 = makeWorker(bus, 'worker1', 'manager1')
    const worker2 = makeWorker(bus, 'worker2', 'manager1')

    vi.spyOn(worker1, 'execute').mockResolvedValue(makeSuccessResult('task-1', 'worker1'))
    vi.spyOn(worker2, 'execute').mockResolvedValue(makeSuccessResult('task-1', 'worker2'))

    manager.registerWorker(worker1)
    manager.registerWorker(worker2)

    const result = await manager.delegateToWorkerWithFallback(makeTask(), makeContext())
    expect(result.agentName).toBe('worker1')
    expect(result.status).toBe('completed')
  })

  it('falls back to second worker when first returns failed status', async () => {
    const manager = new ManagerAgent(makeConfig('manager1'), bus, { directorName: 'director1' })
    const worker1 = makeWorker(bus, 'worker1', 'manager1')
    const worker2 = makeWorker(bus, 'worker2', 'manager1')

    vi.spyOn(worker1, 'execute').mockResolvedValue(makeFailResult('task-1', 'worker1'))
    vi.spyOn(worker2, 'execute').mockResolvedValue(makeSuccessResult('task-1', 'worker2'))

    manager.registerWorker(worker1)
    manager.registerWorker(worker2)

    const result = await manager.delegateToWorkerWithFallback(makeTask(), makeContext())
    expect(result.agentName).toBe('worker2')
    expect(result.status).toBe('completed')
  })

  it('falls back to second worker when first throws', async () => {
    const manager = new ManagerAgent(makeConfig('manager1'), bus, { directorName: 'director1' })
    const worker1 = makeWorker(bus, 'worker1', 'manager1')
    const worker2 = makeWorker(bus, 'worker2', 'manager1')

    vi.spyOn(worker1, 'execute').mockRejectedValue(new Error('worker1 down'))
    vi.spyOn(worker2, 'execute').mockResolvedValue(makeSuccessResult('task-1', 'worker2'))

    manager.registerWorker(worker1)
    manager.registerWorker(worker2)

    const result = await manager.delegateToWorkerWithFallback(makeTask(), makeContext())
    expect(result.agentName).toBe('worker2')
    expect(result.status).toBe('completed')
  })

  it('falls back to self-execution when all workers return failed status', async () => {
    const manager = new ManagerAgent(makeConfig('manager1'), bus, { directorName: 'director1' })
    const worker1 = makeWorker(bus, 'worker1', 'manager1')
    const worker2 = makeWorker(bus, 'worker2', 'manager1')

    vi.spyOn(worker1, 'execute').mockResolvedValue(makeFailResult('task-1', 'worker1'))
    vi.spyOn(worker2, 'execute').mockResolvedValue(makeFailResult('task-1', 'worker2'))

    manager.registerWorker(worker1)
    manager.registerWorker(worker2)

    const context = makeContext()
    const result = await manager.delegateToWorkerWithFallback(makeTask(), context)
    expect(result.agentName).toBe('manager1')
    expect(result.status).toBe('completed')
  })

  it('self-executes directly when no workers are registered', async () => {
    const manager = new ManagerAgent(makeConfig('manager1'), bus, { directorName: 'director1' })
    const context = makeContext()
    const result = await manager.delegateToWorkerWithFallback(makeTask(), context)
    expect(result.agentName).toBe('manager1')
    expect(result.status).toBe('completed')
  })

  it('tries all workers before falling back to self', async () => {
    const manager = new ManagerAgent(makeConfig('manager1'), bus, { directorName: 'director1' })
    const worker1 = makeWorker(bus, 'worker1', 'manager1')
    const worker2 = makeWorker(bus, 'worker2', 'manager1')
    const worker3 = makeWorker(bus, 'worker3', 'manager1')

    const w1Spy = vi.spyOn(worker1, 'execute').mockResolvedValue(makeFailResult('task-1', 'worker1'))
    const w2Spy = vi.spyOn(worker2, 'execute').mockResolvedValue(makeFailResult('task-1', 'worker2'))
    const w3Spy = vi.spyOn(worker3, 'execute').mockResolvedValue(makeFailResult('task-1', 'worker3'))

    manager.registerWorker(worker1)
    manager.registerWorker(worker2)
    manager.registerWorker(worker3)

    const result = await manager.delegateToWorkerWithFallback(makeTask(), makeContext())
    // All workers failed, so manager self-executes
    expect(result.agentName).toBe('manager1')
    expect(w1Spy).toHaveBeenCalledTimes(1)
    expect(w2Spy).toHaveBeenCalledTimes(1)
    expect(w3Spy).toHaveBeenCalledTimes(1)
  })
})

// ─────────────────────────────────────────────────────────────────────────────
// PlanExecutor Replan Tests
// ─────────────────────────────────────────────────────────────────────────────

describe('PlanExecutor replan', () => {
  let bus: AgentBus

  beforeEach(() => {
    bus = new AgentBus()
  })

  afterEach(() => {
    bus.dispose()
  })

  it('executes plan without replan when all steps succeed', async () => {
    const replanFn = vi.fn()
    const assignFn = vi.fn().mockImplementation(async (step: TaskStep) =>
      makeStepResult(step.id, 'completed')
    )
    const plan: TaskPlan = { goal: 'simple', steps: [makeStep('s1'), makeStep('s2', ['s1'])] }

    const executor = new PlanExecutor(assignFn, bus, replanFn)
    const result = await executor.execute(plan)

    expect(result.status).toBe('completed')
    expect(replanFn).not.toHaveBeenCalled()
  })

  it('triggers replan when a step fails and replanFn is provided', async () => {
    const replanedPlan: TaskPlan = {
      goal: 'recovery goal',
      steps: [makeStep('s2-retry')]
    }
    const replanFn = vi.fn().mockResolvedValue(replanedPlan)

    let callCount = 0
    const assignFn = vi.fn().mockImplementation(async (step: TaskStep) => {
      callCount++
      // First plan: s1 fails; second plan (replan): s2-retry succeeds
      if (step.id === 's1') return makeStepResult('s1', 'failed')
      return makeStepResult(step.id, 'completed')
    })

    const plan: TaskPlan = { goal: 'original goal', steps: [makeStep('s1')] }
    const executor = new PlanExecutor(assignFn, bus, replanFn)
    const result = await executor.execute(plan)

    expect(replanFn).toHaveBeenCalledTimes(1)
    expect(result.status).toBe('completed')
    // Collected results from both executions
    expect(result.stepResults.some(r => r.stepId === 's2-retry')).toBe(true)
  })

  it('does not trigger replan when replanFn is not provided', async () => {
    const assignFn = vi.fn().mockImplementation(async (step: TaskStep) =>
      makeStepResult(step.id, 'failed')
    )
    const plan: TaskPlan = { goal: 'no replan', steps: [makeStep('s1')] }

    const executor = new PlanExecutor(assignFn, bus)
    const result = await executor.execute(plan)

    expect(result.status).toBe('failed')
  })

  it('respects maxReplanAttempts = 2', async () => {
    // Each replan still fails, replanFn should be called at most 2 times
    const replanFn = vi.fn().mockResolvedValue({
      goal: 'retry',
      steps: [makeStep('retry-step')]
    } as TaskPlan)

    const assignFn = vi.fn().mockImplementation(async (step: TaskStep) =>
      makeStepResult(step.id, 'failed')
    )

    const plan: TaskPlan = { goal: 'failing plan', steps: [makeStep('s1')] }
    const executor = new PlanExecutor(assignFn, bus, replanFn)
    const result = await executor.execute(plan)

    // replanFn called at most 2 times (maxReplanAttempts)
    expect(replanFn).toHaveBeenCalledTimes(2)
    expect(result.status).toBe('failed')
  })

  it('stops replanning if replanFn itself throws', async () => {
    const replanFn = vi.fn().mockRejectedValue(new Error('replan service unavailable'))
    const assignFn = vi.fn().mockImplementation(async (step: TaskStep) =>
      makeStepResult(step.id, 'failed')
    )

    const plan: TaskPlan = { goal: 'plan with broken replan', steps: [makeStep('s1')] }
    const executor = new PlanExecutor(assignFn, bus, replanFn)
    const result = await executor.execute(plan)

    // Should return failed gracefully without throwing
    expect(result.status).toBe('failed')
    expect(replanFn).toHaveBeenCalledTimes(1)
  })

  it('accumulates stepResults across replan iterations', async () => {
    const replanedPlan: TaskPlan = {
      goal: 'recovery',
      steps: [makeStep('s-recovery')]
    }
    const replanFn = vi.fn().mockResolvedValue(replanedPlan)

    const assignFn = vi.fn().mockImplementation(async (step: TaskStep) => {
      if (step.id === 's-original') return makeStepResult('s-original', 'failed')
      return makeStepResult(step.id, 'completed')
    })

    const plan: TaskPlan = { goal: 'original', steps: [makeStep('s-original')] }
    const executor = new PlanExecutor(assignFn, bus, replanFn)
    const result = await executor.execute(plan)

    // Both original failed step and recovery step should be in stepResults
    const stepIds = result.stepResults.map(r => r.stepId)
    expect(stepIds).toContain('s-original')
    expect(stepIds).toContain('s-recovery')
  })

  it('passes correct arguments to replanFn', async () => {
    const replanFn = vi.fn().mockResolvedValue({
      goal: 'recovery',
      steps: [makeStep('recovery')]
    } as TaskPlan)

    const assignFn = vi.fn().mockImplementation(async (step: TaskStep) =>
      makeStepResult(step.id, 'failed')
    )

    const originalPlan: TaskPlan = { goal: 'test replan args', steps: [makeStep('step1')] }
    const executor = new PlanExecutor(assignFn, bus, replanFn)
    await executor.execute(originalPlan)

    expect(replanFn).toHaveBeenCalledWith(
      expect.objectContaining({ goal: 'test replan args' }), // originalPlan
      expect.any(Array),  // completedResults
      expect.objectContaining({ id: 'step1' }), // failedStep
      expect.any(String)  // failureReason
    )
  })
})
