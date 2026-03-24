import type { TaskPlan, TaskStep, StepResult } from './TaskPlanner'
import type { AgentBus } from './AgentBus'
import { createChildLogger } from '../logger'
import { AgentLogger } from './AgentLogger'

const log = createChildLogger('plan-executor')

export interface PlanResult {
  goal: string
  status: 'completed' | 'partial' | 'failed'
  stepResults: StepResult[]
  totalDurationMs: number
  totalTokenUsage: { prompt: number; completion: number }
}

type AssignFn = (step: TaskStep, completedResults: Map<string, StepResult>) => Promise<StepResult>

/**
 * 重规划函数签名：接收原计划、已完成的步骤结果、失败的步骤和失败原因，
 * 返回一个修订后的新计划。
 */
type ReplanFn = (
  originalPlan: TaskPlan,
  completedResults: StepResult[],
  failedStep: TaskStep,
  failureReason: string
) => Promise<TaskPlan>

export class PlanExecutor {
  /** 最大重规划次数 */
  private readonly maxReplanAttempts = 2

  constructor(
    private assignToManager: AssignFn,
    private bus: AgentBus,
    /** 可选的重规划函数；若未提供则跳过重规划逻辑 */
    private replanFn?: ReplanFn
  ) {}

  async execute(plan: TaskPlan): Promise<PlanResult> {
    const startTime = Date.now()
    let replanCount = 0
    AgentLogger.log('director', 'director', 'info', `PlanExecutor: 开始执行计划 "${plan.goal}"，共 ${plan.steps.length} 步`)

    // 持久化收集所有步骤结果（跨重规划迭代）
    const allCollectedResults: StepResult[] = []

    let currentPlan = plan

    while (true) {
      const result = await this.executeOnce(currentPlan)
      allCollectedResults.push(...result.stepResults)

      // 如果成功完成，直接返回
      if (result.status === 'completed') {
        return {
          ...result,
          stepResults: allCollectedResults,
          totalDurationMs: Date.now() - startTime,
          totalTokenUsage: this.sumTokenUsage(allCollectedResults)
        }
      }

      // 无重规划函数，或已达到重规划上限
      if (!this.replanFn || replanCount >= this.maxReplanAttempts) {
        return {
          ...result,
          stepResults: allCollectedResults,
          totalDurationMs: Date.now() - startTime,
          totalTokenUsage: this.sumTokenUsage(allCollectedResults)
        }
      }

      // 找出失败的步骤（取第一个）
      const failedStepResult = result.stepResults.find(r => r.status === 'failed')
      if (!failedStepResult) {
        // partial 但没有明确失败步骤（死锁等），不做重规划
        return {
          ...result,
          stepResults: allCollectedResults,
          totalDurationMs: Date.now() - startTime,
          totalTokenUsage: this.sumTokenUsage(allCollectedResults)
        }
      }

      const failedStep = currentPlan.steps.find(s => s.id === failedStepResult.stepId)
      if (!failedStep) {
        return {
          ...result,
          stepResults: allCollectedResults,
          totalDurationMs: Date.now() - startTime,
          totalTokenUsage: this.sumTokenUsage(allCollectedResults)
        }
      }

      replanCount++
      log.warn(
        {
          replanCount,
          maxReplanAttempts: this.maxReplanAttempts,
          failedStepId: failedStep.id,
          reason: failedStepResult.output
        },
        `步骤失败，触发第 ${replanCount} 次重规划`
      )

      try {
        const completedSoFar = allCollectedResults.filter(r => r.status === 'completed')
        currentPlan = await this.replanFn(
          currentPlan,
          completedSoFar,
          failedStep,
          failedStepResult.output
        )
        log.info({ newStepCount: currentPlan.steps.length }, '重规划成功，继续执行新计划')
      } catch (replanError) {
        log.error(
          { error: replanError instanceof Error ? replanError.message : String(replanError) },
          '重规划失败，放弃重试'
        )
        return {
          ...result,
          stepResults: allCollectedResults,
          totalDurationMs: Date.now() - startTime,
          totalTokenUsage: this.sumTokenUsage(allCollectedResults)
        }
      }
    }
  }

  /**
   * 执行单次计划（不含重规划逻辑）。
   * 内部使用，与原始 execute 逻辑相同。
   */
  private async executeOnce(plan: TaskPlan): Promise<PlanResult> {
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
        readySteps.map(step => {
          AgentLogger.log('director', 'director', 'info', `执行步骤 ${step.id}: ${step.description} → ${step.assignTo}`)
          return this.assignToManager(step, new Map(completedResults))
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
        })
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

  private sumTokenUsage(results: StepResult[]): { prompt: number; completion: number } {
    return results.reduce(
      (acc, r) => ({
        prompt: acc.prompt + (r.tokenUsage?.prompt ?? 0),
        completion: acc.completion + (r.tokenUsage?.completion ?? 0)
      }),
      { prompt: 0, completion: 0 }
    )
  }

  private aggregateResults(
    plan: TaskPlan,
    results: StepResult[],
    startTime: number,
    unexecutedCount = 0
  ): PlanResult {
    const totalDurationMs = Date.now() - startTime
    const totalTokenUsage = this.sumTokenUsage(results)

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
