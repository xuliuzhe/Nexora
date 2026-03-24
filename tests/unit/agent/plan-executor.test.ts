import { describe, it, expect, vi, beforeEach } from 'vitest'
import { PlanExecutor } from '../../../src/main/agent/PlanExecutor'
import type { PlanResult } from '../../../src/main/agent/PlanExecutor'
import type { TaskPlan, TaskStep, StepResult } from '../../../src/main/agent/TaskPlanner'
import { AgentBus } from '../../../src/main/agent/AgentBus'

// ─────────────────────────────────────────────────────────────────────────────
// Helpers
// ─────────────────────────────────────────────────────────────────────────────

function makeStep(
  id: string,
  dependsOn: string[] = [],
  assignTo = 'manager1'
): TaskStep {
  return {
    id,
    description: `Step ${id}`,
    assignTo,
    dependsOn,
    priority: 'medium',
    expectedOutput: `Output of ${id}`
  }
}

function makeStepResult(
  stepId: string,
  status: 'completed' | 'failed' = 'completed',
  agentName = 'manager1'
): StepResult {
  return {
    stepId,
    status,
    output: `Output of ${stepId}`,
    agentName,
    durationMs: 10,
    tokenUsage: { prompt: 5, completion: 3 }
  }
}

function makeAssignFn(
  results: Map<string, StepResult>
): (step: TaskStep, _completed: Map<string, StepResult>) => Promise<StepResult> {
  return vi.fn().mockImplementation(async (step: TaskStep) => {
    const result = results.get(step.id)
    if (!result) {
      return makeStepResult(step.id, 'completed', step.assignTo)
    }
    return result
  })
}

function makeBus(): AgentBus {
  return new AgentBus()
}

// ─────────────────────────────────────────────────────────────────────────────
// Tests
// ─────────────────────────────────────────────────────────────────────────────

describe('PlanExecutor', () => {
  let bus: AgentBus

  beforeEach(() => {
    bus = makeBus()
  })

  afterEach(() => {
    bus.dispose()
  })

  // ── 1. Single step plan executes successfully ────────────────────────────

  describe('single step plan', () => {
    it('executes a single step and returns completed status', async () => {
      const plan: TaskPlan = {
        goal: 'do one thing',
        steps: [makeStep('s1')]
      }
      const assignFn = makeAssignFn(new Map([['s1', makeStepResult('s1', 'completed')]]))
      const executor = new PlanExecutor(assignFn, bus)

      const result = await executor.execute(plan)

      expect(result.status).toBe('completed')
      expect(result.goal).toBe('do one thing')
      expect(result.stepResults).toHaveLength(1)
      expect(result.stepResults[0].stepId).toBe('s1')
      expect(result.stepResults[0].status).toBe('completed')
    })

    it('calls assignToManager exactly once for a single step', async () => {
      const plan: TaskPlan = {
        goal: 'single',
        steps: [makeStep('s1')]
      }
      const assignFn = makeAssignFn(new Map())
      const executor = new PlanExecutor(assignFn, bus)

      await executor.execute(plan)

      expect(assignFn).toHaveBeenCalledTimes(1)
      expect(assignFn).toHaveBeenCalledWith(
        expect.objectContaining({ id: 's1' }),
        expect.any(Map)
      )
    })
  })

  // ── 2. Sequential steps (s2 depends on s1) execute in order ─────────────

  describe('sequential execution', () => {
    it('executes s1 before s2 when s2 dependsOn s1', async () => {
      const callOrder: string[] = []

      const plan: TaskPlan = {
        goal: 'sequential',
        steps: [makeStep('s1', []), makeStep('s2', ['s1'])]
      }

      const assignFn = vi.fn().mockImplementation(async (step: TaskStep) => {
        callOrder.push(step.id)
        return makeStepResult(step.id, 'completed')
      })
      const executor = new PlanExecutor(assignFn, bus)

      const result = await executor.execute(plan)

      expect(callOrder).toEqual(['s1', 's2'])
      expect(result.status).toBe('completed')
      expect(result.stepResults).toHaveLength(2)
    })

    it('passes completed results map to each step', async () => {
      const capturedMaps: Map<string, StepResult>[] = []

      const plan: TaskPlan = {
        goal: 'pass context',
        steps: [makeStep('s1', []), makeStep('s2', ['s1'])]
      }

      const assignFn = vi.fn().mockImplementation(async (step: TaskStep, completed: Map<string, StepResult>) => {
        capturedMaps.push(new Map(completed))
        return makeStepResult(step.id, 'completed')
      })
      const executor = new PlanExecutor(assignFn, bus)

      await executor.execute(plan)

      // s1 receives empty map (no completed steps yet)
      expect(capturedMaps[0].size).toBe(0)
      // s2 receives map with s1 completed
      expect(capturedMaps[1].has('s1')).toBe(true)
    })

    it('executes a chain of 3 steps in order', async () => {
      const callOrder: string[] = []

      const plan: TaskPlan = {
        goal: 'chain',
        steps: [
          makeStep('s1', []),
          makeStep('s2', ['s1']),
          makeStep('s3', ['s2'])
        ]
      }

      const assignFn = vi.fn().mockImplementation(async (step: TaskStep) => {
        callOrder.push(step.id)
        return makeStepResult(step.id, 'completed')
      })
      const executor = new PlanExecutor(assignFn, bus)

      await executor.execute(plan)

      expect(callOrder).toEqual(['s1', 's2', 's3'])
    })
  })

  // ── 3. Independent steps execute in parallel ─────────────────────────────

  describe('parallel execution', () => {
    it('executes s1 and s2 (no deps) before s3 (depends on both)', async () => {
      const callOrder: string[] = []
      // Use promises to simulate that s1/s2 both start before s3
      let s1Resolve!: () => void
      let s2Resolve!: () => void
      const s1Started = new Promise<void>(res => { s1Resolve = res })
      const s2Started = new Promise<void>(res => { s2Resolve = res })

      const plan: TaskPlan = {
        goal: 'parallel then converge',
        steps: [
          makeStep('s1', []),
          makeStep('s2', []),
          makeStep('s3', ['s1', 's2'])
        ]
      }

      const assignFn = vi.fn().mockImplementation(async (step: TaskStep) => {
        callOrder.push(step.id)
        if (step.id === 's1') {
          s1Resolve()
          await s2Started // wait for s2 to also start (confirms parallel)
        } else if (step.id === 's2') {
          s2Resolve()
          await s1Started
        }
        return makeStepResult(step.id, 'completed')
      })
      const executor = new PlanExecutor(assignFn, bus)

      const result = await executor.execute(plan)

      // s1 and s2 must appear before s3
      expect(callOrder.indexOf('s1')).toBeLessThan(callOrder.indexOf('s3'))
      expect(callOrder.indexOf('s2')).toBeLessThan(callOrder.indexOf('s3'))
      // s3 appears last
      expect(callOrder[callOrder.length - 1]).toBe('s3')
      expect(result.status).toBe('completed')
      expect(result.stepResults).toHaveLength(3)
    })

    it('calls assignFn for s1 and s2 simultaneously (parallel batch)', async () => {
      const activeCalls: string[] = []
      const maxConcurrent = { value: 0 }
      let currentActive = 0

      const plan: TaskPlan = {
        goal: 'parallel',
        steps: [makeStep('s1', []), makeStep('s2', [])]
      }

      const assignFn = vi.fn().mockImplementation(async (step: TaskStep) => {
        currentActive++
        activeCalls.push(step.id)
        maxConcurrent.value = Math.max(maxConcurrent.value, currentActive)
        await new Promise(res => setTimeout(res, 10))
        currentActive--
        return makeStepResult(step.id, 'completed')
      })
      const executor = new PlanExecutor(assignFn, bus)

      await executor.execute(plan)

      // Both steps should have run concurrently
      expect(maxConcurrent.value).toBe(2)
      expect(assignFn).toHaveBeenCalledTimes(2)
    })
  })

  // ── 4. Failed step status and partial plan result ────────────────────────

  describe('failed step handling', () => {
    it('marks a failed step with status "failed" in stepResults', async () => {
      const plan: TaskPlan = {
        goal: 'partial failure',
        steps: [makeStep('s1', []), makeStep('s2', [])]
      }

      const assignFn = vi.fn().mockImplementation(async (step: TaskStep) => {
        if (step.id === 's2') {
          return makeStepResult('s2', 'failed')
        }
        return makeStepResult(step.id, 'completed')
      })
      const executor = new PlanExecutor(assignFn, bus)

      const result = await executor.execute(plan)

      expect(result.status).toBe('partial')
      const s2Result = result.stepResults.find(r => r.stepId === 's2')
      expect(s2Result?.status).toBe('failed')
    })

    it('sets PlanResult status to "partial" when some succeed and some fail', async () => {
      const plan: TaskPlan = {
        goal: 'mixed results',
        steps: [makeStep('s1', []), makeStep('s2', []), makeStep('s3', [])]
      }

      const assignFn = vi.fn().mockImplementation(async (step: TaskStep) => {
        return makeStepResult(step.id, step.id === 's2' ? 'failed' : 'completed')
      })
      const executor = new PlanExecutor(assignFn, bus)

      const result = await executor.execute(plan)

      expect(result.status).toBe('partial')
    })

    it('does not execute a step if a dependency failed', async () => {
      const plan: TaskPlan = {
        goal: 'cascade failure',
        steps: [makeStep('s1', []), makeStep('s2', ['s1'])]
      }

      const assignFn = vi.fn().mockImplementation(async (step: TaskStep) => {
        return makeStepResult(step.id, 'failed')
      })
      const executor = new PlanExecutor(assignFn, bus)

      const result = await executor.execute(plan)

      // s1 fails, s2 depends on s1 so s2 never executes (dead-lock detection fires)
      expect(assignFn).toHaveBeenCalledTimes(1)
      expect(result.stepResults).toHaveLength(1)
      expect(result.stepResults[0].stepId).toBe('s1')
    })

    it('handles assignFn throwing an error and captures it as failed step', async () => {
      const plan: TaskPlan = {
        goal: 'error thrown',
        steps: [makeStep('s1', [])]
      }

      const assignFn = vi.fn().mockRejectedValue(new Error('agent error'))
      const executor = new PlanExecutor(assignFn, bus)

      const result = await executor.execute(plan)

      expect(result.status).toBe('failed')
      expect(result.stepResults[0].status).toBe('failed')
      expect(result.stepResults[0].output).toContain('agent error')
    })
  })

  // ── 5. All steps fail → status "failed" ──────────────────────────────────

  describe('all steps fail', () => {
    it('returns status "failed" when all steps fail', async () => {
      const plan: TaskPlan = {
        goal: 'total failure',
        steps: [makeStep('s1', []), makeStep('s2', [])]
      }

      const assignFn = vi.fn().mockImplementation(async (step: TaskStep) => {
        return makeStepResult(step.id, 'failed')
      })
      const executor = new PlanExecutor(assignFn, bus)

      const result = await executor.execute(plan)

      expect(result.status).toBe('failed')
      expect(result.stepResults.every(r => r.status === 'failed')).toBe(true)
    })

    it('includes all failed step results in stepResults array', async () => {
      const plan: TaskPlan = {
        goal: 'all fail',
        steps: [makeStep('s1', []), makeStep('s2', []), makeStep('s3', [])]
      }

      const assignFn = vi.fn().mockResolvedValue(makeStepResult('x', 'failed'))
      const executor = new PlanExecutor(assignFn, bus)

      const result = await executor.execute(plan)

      expect(result.stepResults).toHaveLength(3)
      expect(result.status).toBe('failed')
    })
  })

  // ── 6. Dead-lock detection (circular deps) ────────────────────────────────

  describe('dead-lock detection', () => {
    it('returns partial when circular dependencies create a dead-lock', async () => {
      // s1 depends on s2, s2 depends on s1 → circular dead-lock
      const plan: TaskPlan = {
        goal: 'circular',
        steps: [makeStep('s1', ['s2']), makeStep('s2', ['s1'])]
      }

      const assignFn = vi.fn().mockImplementation(async (step: TaskStep) => {
        return makeStepResult(step.id, 'completed')
      })
      const executor = new PlanExecutor(assignFn, bus)

      const result = await executor.execute(plan)

      // No steps can execute due to circular deps
      expect(assignFn).not.toHaveBeenCalled()
      // Result should reflect the empty execution
      expect(result.stepResults).toHaveLength(0)
    })

    it('executes independent steps before hitting a dead-lock', async () => {
      // s1 has no deps (executes), s2 and s3 have circular deps (blocked)
      const plan: TaskPlan = {
        goal: 'partial dead-lock',
        steps: [
          makeStep('s1', []),
          makeStep('s2', ['s3']),
          makeStep('s3', ['s2'])
        ]
      }

      const assignFn = vi.fn().mockImplementation(async (step: TaskStep) => {
        return makeStepResult(step.id, 'completed')
      })
      const executor = new PlanExecutor(assignFn, bus)

      const result = await executor.execute(plan)

      // Only s1 executes, s2 and s3 are in dead-lock
      expect(assignFn).toHaveBeenCalledTimes(1)
      expect(result.stepResults).toHaveLength(1)
      expect(result.stepResults[0].stepId).toBe('s1')
      // s1 completed but s2, s3 were stuck — partial
      expect(result.status).toBe('partial')
    })

    it('does not hang indefinitely on circular dependencies', async () => {
      const plan: TaskPlan = {
        goal: 'no hang',
        steps: [makeStep('s1', ['s2']), makeStep('s2', ['s1'])]
      }

      const assignFn = vi.fn().mockResolvedValue(makeStepResult('x', 'completed'))
      const executor = new PlanExecutor(assignFn, bus)

      // Should resolve, not hang
      await expect(executor.execute(plan)).resolves.toBeDefined()
    })
  })

  // ── 7. Empty plan → completed immediately ────────────────────────────────

  describe('empty plan', () => {
    it('returns completed status for empty plan', async () => {
      const plan: TaskPlan = {
        goal: 'nothing to do',
        steps: []
      }

      const assignFn = vi.fn()
      const executor = new PlanExecutor(assignFn, bus)

      const result = await executor.execute(plan)

      expect(result.status).toBe('completed')
      expect(result.stepResults).toHaveLength(0)
      expect(result.goal).toBe('nothing to do')
    })

    it('never calls assignToManager for empty plan', async () => {
      const plan: TaskPlan = { goal: 'empty', steps: [] }
      const assignFn = vi.fn()
      const executor = new PlanExecutor(assignFn, bus)

      await executor.execute(plan)

      expect(assignFn).not.toHaveBeenCalled()
    })

    it('returns zero token usage for empty plan', async () => {
      const plan: TaskPlan = { goal: 'empty', steps: [] }
      const assignFn = vi.fn()
      const executor = new PlanExecutor(assignFn, bus)

      const result = await executor.execute(plan)

      expect(result.totalTokenUsage).toEqual({ prompt: 0, completion: 0 })
    })
  })

  // ── 8. Token usage aggregation ───────────────────────────────────────────

  describe('token usage aggregation', () => {
    it('sums prompt and completion tokens across all step results', async () => {
      const plan: TaskPlan = {
        goal: 'aggregate tokens',
        steps: [makeStep('s1', []), makeStep('s2', []), makeStep('s3', [])]
      }

      const assignFn = vi.fn().mockImplementation(async (step: TaskStep): Promise<StepResult> => {
        return {
          stepId: step.id,
          status: 'completed',
          output: 'done',
          agentName: 'manager1',
          durationMs: 10,
          tokenUsage: { prompt: 100, completion: 50 }
        }
      })
      const executor = new PlanExecutor(assignFn, bus)

      const result = await executor.execute(plan)

      expect(result.totalTokenUsage.prompt).toBe(300)
      expect(result.totalTokenUsage.completion).toBe(150)
    })

    it('handles steps with zero token usage', async () => {
      const plan: TaskPlan = {
        goal: 'zero tokens',
        steps: [makeStep('s1', [])]
      }

      const assignFn = vi.fn().mockImplementation(async (step: TaskStep): Promise<StepResult> => {
        return {
          stepId: step.id,
          status: 'completed',
          output: 'done',
          agentName: 'manager1',
          durationMs: 0,
          tokenUsage: { prompt: 0, completion: 0 }
        }
      })
      const executor = new PlanExecutor(assignFn, bus)

      const result = await executor.execute(plan)

      expect(result.totalTokenUsage).toEqual({ prompt: 0, completion: 0 })
    })

    it('includes failed step token usage in total', async () => {
      const plan: TaskPlan = {
        goal: 'include failed tokens',
        steps: [makeStep('s1', []), makeStep('s2', [])]
      }

      const assignFn = vi.fn().mockImplementation(async (step: TaskStep): Promise<StepResult> => {
        return {
          stepId: step.id,
          status: step.id === 's2' ? 'failed' : 'completed',
          output: 'done',
          agentName: 'manager1',
          durationMs: 5,
          tokenUsage: { prompt: 10, completion: 5 }
        }
      })
      const executor = new PlanExecutor(assignFn, bus)

      const result = await executor.execute(plan)

      expect(result.totalTokenUsage.prompt).toBe(20)
      expect(result.totalTokenUsage.completion).toBe(10)
    })

    it('records non-zero totalDurationMs', async () => {
      const plan: TaskPlan = {
        goal: 'timing',
        steps: [makeStep('s1', [])]
      }

      const assignFn = vi.fn().mockImplementation(async (step: TaskStep): Promise<StepResult> => {
        await new Promise(res => setTimeout(res, 5))
        return makeStepResult(step.id, 'completed')
      })
      const executor = new PlanExecutor(assignFn, bus)

      const result = await executor.execute(plan)

      expect(result.totalDurationMs).toBeGreaterThan(0)
    })
  })

  // ── 9. PlanResult structure ───────────────────────────────────────────────

  describe('PlanResult structure', () => {
    it('always includes goal from the plan', async () => {
      const plan: TaskPlan = {
        goal: 'my specific goal',
        steps: [makeStep('s1', [])]
      }
      const assignFn = vi.fn().mockResolvedValue(makeStepResult('s1', 'completed'))
      const executor = new PlanExecutor(assignFn, bus)

      const result = await executor.execute(plan)

      expect(result.goal).toBe('my specific goal')
    })

    it('stepResults contains one entry per executed step', async () => {
      const plan: TaskPlan = {
        goal: 'count results',
        steps: [makeStep('s1', []), makeStep('s2', []), makeStep('s3', ['s1'])]
      }
      const assignFn = vi.fn().mockImplementation(async (step: TaskStep) =>
        makeStepResult(step.id, 'completed')
      )
      const executor = new PlanExecutor(assignFn, bus)

      const result = await executor.execute(plan)

      expect(result.stepResults).toHaveLength(3)
      const stepIds = result.stepResults.map(r => r.stepId)
      expect(stepIds).toContain('s1')
      expect(stepIds).toContain('s2')
      expect(stepIds).toContain('s3')
    })
  })
})
