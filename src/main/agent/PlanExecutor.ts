import type { TaskPlan, TaskStep, StepResult } from './TaskPlanner'
import type { AgentBus } from './AgentBus'
import { createChildLogger } from '../logger'

const log = createChildLogger('plan-executor')

export interface PlanResult {
  goal: string
  status: 'completed' | 'partial' | 'failed'
  stepResults: StepResult[]
  totalDurationMs: number
  totalTokenUsage: { prompt: number; completion: number }
}

type AssignFn = (step: TaskStep, completedResults: Map<string, StepResult>) => Promise<StepResult>

export class PlanExecutor {
  constructor(
    private assignToManager: AssignFn,
    private bus: AgentBus
  ) {}

  async execute(plan: TaskPlan): Promise<PlanResult> {
    const startTime = Date.now()
    const completedResults = new Map<string, StepResult>()
    const pending = new Set<string>(plan.steps.map(s => s.id))
    const stepMap = new Map<string, TaskStep>(plan.steps.map(s => [s.id, s]))

    // Handle empty plan
    if (plan.steps.length === 0) {
      return this.aggregateResults(plan, [], startTime)
    }

    while (pending.size > 0) {
      // Find steps whose dependencies are all completed
      const readySteps: TaskStep[] = []
      for (const stepId of pending) {
        const step = stepMap.get(stepId)!
        const allDepsCompleted = step.dependsOn.every(depId =>
          completedResults.has(depId) && completedResults.get(depId)!.status === 'completed'
        )
        if (allDepsCompleted) {
          readySteps.push(step)
        }
      }

      // Dead-lock detection: pending steps exist but none are ready
      if (readySteps.length === 0) {
        log.warn(`Dead-lock detected: ${pending.size} pending steps but none are ready. Possible circular dependencies.`)
        break
      }

      // Execute all ready steps in parallel
      const settled = await Promise.allSettled(
        readySteps.map(step =>
          this.assignToManager(step, new Map(completedResults))
            .then(result => ({ step, result }))
            .catch(err => {
              const failResult: StepResult = {
                stepId: step.id,
                status: 'failed',
                output: err instanceof Error ? err.message : String(err),
                agentName: step.assignTo,
                durationMs: 0,
                tokenUsage: { prompt: 0, completion: 0 }
              }
              return { step, result: failResult }
            })
        )
      )

      // Process results
      for (const outcome of settled) {
        if (outcome.status === 'fulfilled') {
          const { step, result } = outcome.value
          completedResults.set(step.id, result)
          pending.delete(step.id)
        } else {
          // This branch should not be reached due to inner .catch(), but handle defensively
          log.error('Unexpected rejection in parallel step execution', outcome.reason)
        }
      }
    }

    const allResults = Array.from(completedResults.values())
    // Steps that were never executed (dead-locked or had failed dependencies)
    const unexecutedCount = plan.steps.length - completedResults.size
    return this.aggregateResults(plan, allResults, startTime, unexecutedCount)
  }

  private aggregateResults(
    plan: TaskPlan,
    results: StepResult[],
    startTime: number,
    unexecutedCount = 0
  ): PlanResult {
    const totalDurationMs = Date.now() - startTime

    const totalTokenUsage = results.reduce(
      (acc, r) => ({
        prompt: acc.prompt + (r.tokenUsage?.prompt ?? 0),
        completion: acc.completion + (r.tokenUsage?.completion ?? 0)
      }),
      { prompt: 0, completion: 0 }
    )

    let status: PlanResult['status']
    if (plan.steps.length === 0) {
      // Empty plan always completes
      status = 'completed'
    } else if (unexecutedCount > 0) {
      // Some steps were never executed (dead-lock or cascaded failure)
      const completedCount = results.filter(r => r.status === 'completed').length
      status = completedCount > 0 ? 'partial' : 'failed'
    } else {
      const completedCount = results.filter(r => r.status === 'completed').length
      const failedCount = results.filter(r => r.status === 'failed').length

      if (failedCount === 0) {
        status = 'completed'
      } else if (completedCount === 0) {
        status = 'failed'
      } else {
        status = 'partial'
      }
    }

    return {
      goal: plan.goal,
      status,
      stepResults: results,
      totalDurationMs,
      totalTokenUsage
    }
  }
}
