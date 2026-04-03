import type { AgentContext, AgentTask, AgentTaskResult } from './types'
import { AgentBus, type AgentRelation } from './AgentBus'
import { IntentClassifier, type IntentResult } from './IntentClassifier'
import { ConcurrencyLimiter } from './ConcurrencyLimiter'
import { TaskPlanner, type TaskStep, type StepResult } from './TaskPlanner'
import { PlanExecutor, type PlanResult } from './PlanExecutor'
import type { ManagerAgent } from './ManagerAgent'
import type { LLMClient } from '../llm/types'
import type { WorkerPool } from '../worker/WorkerPool'
import type { ToolRegistry } from '../tool/ToolRegistry'
import type { AgentMemory } from '../memory/AgentMemory'
import { randomUUID } from 'crypto'
import { createChildLogger } from '../logger'
import { emitToRenderer } from '../bridge/eventEmitter'
import { IPC } from '../../shared/ipcChannels'
import { AgentLogger } from './AgentLogger'

const log = createChildLogger('director')

/**
 * DirectorAgent -- the top-level orchestrator (replaces CoordinatorAgent).
 *
 * It maintains a set of ManagerAgents and routes user messages through a
 * 3-branch flow identical to CoordinatorAgent's handleMessage contract:
 *   1. quick_answer  -> direct LLM response
 *   2. single_agent  -> delegate to one ManagerAgent
 *   3. multi_agent   -> create TaskPlan -> PlanExecutor.execute()
 */
export class DirectorAgent {
  readonly name = 'director'
  readonly userId: string
  readonly bus: AgentBus
  readonly layer = 'director' as const

  private managers = new Map<string, ManagerAgent>()
  private planner: TaskPlanner
  private planExecutor!: PlanExecutor
  private classifier: IntentClassifier
  private limiter: ConcurrencyLimiter
  private routerClient: LLMClient
  private executorClient: LLMClient
  private activeTasks = new Map<string, AbortController>()
  private workerPool?: WorkerPool
  private toolRegistry?: ToolRegistry
  private agentMemory?: AgentMemory

  constructor(
    userId: string,
    routerClient: LLMClient,
    executorClient: LLMClient,
    agentMemory?: AgentMemory
  ) {
    this.userId = userId
    this.bus = new AgentBus()
    this.routerClient = routerClient
    this.executorClient = executorClient
    this.agentMemory = agentMemory
    this.limiter = new ConcurrencyLimiter(3)
    this.classifier = new IntentClassifier(routerClient, '')
    this.planner = new TaskPlanner(executorClient, this.managers)
    this.rebuildPlanExecutor()
  }

  // ── Manager registration ─────────────────────────────────────────────

  registerManager(manager: ManagerAgent): void {
    this.managers.set(manager.config.name, manager)
    // Rebuild planner & executor whenever the manager set changes
    this.planner = new TaskPlanner(this.executorClient, this.managers)
    this.rebuildPlanExecutor()
  }

  getManager(name: string): ManagerAgent | undefined {
    return this.managers.get(name)
  }

  listManagers(): ManagerAgent[] {
    return Array.from(this.managers.values())
  }

  // ── Classifier rebuild ────────────────────────────────────────────────

  refreshClassifier(): void {
    const descriptions = this.listManagers()
      .map(m => `- ${m.config.name}: ${m.config.description} (能力: ${m.config.capabilities.join(', ')})`)
      .join('\n')
    this.classifier = new IntentClassifier(this.routerClient, descriptions)
  }

  // ── Hierarchy registration ────────────────────────────────────────────

  /**
   * Build the full topology and register it in the AgentBus so that
   * onFromSuperior / onFromSubordinate / onFromPeer filters work.
   */
  registerHierarchy(): void {
    const managerNames = Array.from(this.managers.keys())

    // Director relation
    const directorRelation: AgentRelation = {
      name: `director-${this.userId}`,
      layer: 'director',
      subordinates: managerNames,
      peers: []
    }

    const relations: AgentRelation[] = [directorRelation]

    // Manager relations + worker relations
    for (const manager of this.managers.values()) {
      const workerNames = manager.listWorkers().map(w => w.config.name)
      const peerNames = managerNames.filter(n => n !== manager.config.name)

      relations.push({
        name: manager.config.name,
        layer: 'manager',
        superior: directorRelation.name,
        subordinates: workerNames,
        peers: peerNames
      })

      for (const worker of manager.listWorkers()) {
        relations.push({
          name: worker.config.name,
          layer: 'worker',
          superior: manager.config.name,
          subordinates: [],
          peers: workerNames.filter(n => n !== worker.config.name)
        })
      }
    }

    this.bus.registerHierarchy(relations)
  }

  // ── External resource injection ───────────────────────────────────────

  setWorkerPool(pool: WorkerPool): void {
    this.workerPool = pool
  }

  setToolRegistry(registry: ToolRegistry): void {
    this.toolRegistry = registry
  }

  setAgentMemory(memory: AgentMemory): void {
    this.agentMemory = memory
  }

  /**
   * Inject memory context into a manager and all its worker agents.
   */
  private injectMemoryIntoManager(manager: ManagerAgent, workspaceId: string): void {
    if (!this.agentMemory) return

    const agentMemoryText = this.agentMemory.buildInjectionText(manager.config.name, workspaceId, 2000)
    manager.setMemoryContext({ agentMemory: agentMemoryText, userMemory: [] })

    for (const worker of manager.listWorkers()) {
      const workerMemoryText = this.agentMemory.buildInjectionText(worker.config.name, workspaceId, 2000)
      worker.setMemoryContext({ agentMemory: workerMemoryText, userMemory: [] })
    }
  }

  // ── Main entry point (same contract as CoordinatorAgent.handleMessage) ─

  async handleMessage(message: string, context: AgentContext): Promise<string> {
    log.info({ userId: this.userId, msgLen: message.length }, 'Handling message')
    AgentLogger.log('director', 'router', 'info', `收到用户消息: ${message.substring(0, 100)}`)

    // Targeted agent routing — skip classification and route directly
    if (context.targetAgent) {
      return this.executeTargetedAgent(message, context)
    }

    const intent = await this.classifier.classify(message)
    log.debug({ intent: intent.type, agent: intent.agentName }, 'Intent classified')
    AgentLogger.log('director', 'router', 'info', `意图分类: ${intent.type}${intent.agentName ? ` → ${intent.agentName}` : ''}`)

    if (intent.type === 'quick_answer') {
      return this.quickAnswer(message, context)
    }

    if (intent.type === 'multi_agent') {
      return this.executeMultiAgent(message, context)
    }

    // single_agent
    return this.executeSingleAgent(message, intent, context)
  }

  // ── quick_answer branch ───────────────────────────────────────────────

  private async quickAnswer(message: string, context: AgentContext): Promise<string> {
    const response = await this.executorClient.chat({
      messages: [
        { role: 'system', content: '你是一个友好的 AI 助手。用简洁的中文回复。' },
        ...context.memories.map(m => ({ role: 'system' as const, content: `记忆: ${m}` })),
        { role: 'user', content: message }
      ],
      abortSignal: context.abortSignal
    })
    return response.content
  }

  // ── single_agent branch ───────────────────────────────────────────────

  private async executeSingleAgent(
    message: string,
    intent: IntentResult,
    context: AgentContext
  ): Promise<string> {
    const manager = intent.agentName
      ? this.managers.get(intent.agentName)
      : this.managers.values().next().value

    if (!manager) {
      log.warn({ intent }, 'No manager found, falling back to quick answer')
      return this.quickAnswer(message, context)
    }

    // 在任务执行前注入 agent 记忆上下文
    this.injectMemoryIntoManager(manager, context.workspaceId ?? '')

    const taskId = randomUUID()
    const abortController = new AbortController()
    this.activeTasks.set(taskId, abortController)

    try {
      const task: AgentTask = {
        id: taskId,
        type: manager.config.name,
        description: message,
        input: {},
        priority: 5,
        abortController
      }

      const result = await this.limiter.run(() =>
        manager.executeSelfOrDelegate(task, {
          ...context,
          llmClient: this.executorClient,
          abortSignal: abortController.signal,
          toolRegistry: this.toolRegistry,
          onProgress: (event) => {
            this.bus.emit({
              type: 'task.progress',
              agentName: event.agentName,
              taskId,
              data: event,
              timestamp: Date.now()
            })
            emitToRenderer(IPC.EVENT_TOOL_PROGRESS, event)
          }
        })
      )

      return result.output
    } finally {
      this.activeTasks.delete(taskId)
    }
  }

  // ── targeted_agent branch ───────────────────────────────────────────

  /**
   * Route directly to a named agent, bypassing intent classification.
   * Looks for a matching manager first, then searches workers across all managers.
   * Falls back to normal handleMessage flow if no match is found.
   */
  private async executeTargetedAgent(message: string, context: AgentContext): Promise<string> {
    const targetName = context.targetAgent!
    log.info({ targetAgent: targetName }, 'Targeted agent routing')
    AgentLogger.log('director', 'router', 'info', `定向路由至 Agent: ${targetName}`)

    // 1. Check if target matches a manager name
    const manager = this.managers.get(targetName)
    if (manager) {
      const intent: IntentResult = { type: 'single_agent', agentName: targetName, confidence: 1, reasoning: 'targeted routing' }
      return this.executeSingleAgent(message, intent, context)
    }

    // 2. Search workers across all managers
    for (const mgr of this.managers.values()) {
      for (const worker of mgr.listWorkers()) {
        if (worker.config.name === targetName) {
          log.info({ targetAgent: targetName, manager: mgr.config.name }, 'Routing to worker via parent manager')
          const intent: IntentResult = { type: 'single_agent', agentName: mgr.config.name, confidence: 1, reasoning: 'targeted routing via parent manager' }
          return this.executeSingleAgent(message, intent, context)
        }
      }
    }

    // 3. Fallback — remove targetAgent to avoid infinite loop and use normal routing
    log.warn({ targetAgent: targetName }, 'Targeted agent not found, falling back to normal routing')
    const fallbackContext = { ...context, targetAgent: undefined }
    return this.handleMessage(message, fallbackContext)
  }

  // ── multi_agent branch ────────────────────────────────────────────────

  private async executeMultiAgent(message: string, context: AgentContext): Promise<string> {
    const plan = await this.planner.createPlan(message, context)
    AgentLogger.log('director', 'router', 'info', `创建执行计划: ${plan.steps.length} 个步骤`, { steps: plan.steps.map(s => s.description) })

    const planResult = await this.planExecutor.execute(plan)

    return this.summarizePlanResult(planResult, context)
  }

  /**
   * Summarize a PlanResult into a user-facing string via the executor LLM.
   */
  private async summarizePlanResult(planResult: PlanResult, context: AgentContext): Promise<string> {
    const results = planResult.stepResults
    if (results.length === 1 && results[0].status === 'completed') {
      return results[0].output
    }

    const resultsText = results.map(r =>
      `[${r.agentName}] 状态: ${r.status}\n输出: ${r.output.slice(0, 300)}`
    ).join('\n\n---\n\n')

    const response = await this.executorClient.chat({
      messages: [
        {
          role: 'system',
          content: `你是一个任务汇总助手。下面是多个 Manager 完成任务的结果。用简洁中文汇总。如果有失败的任务，说明原因。突出关键结果。`
        },
        { role: 'user', content: `整体目标: ${planResult.goal}\n\n${resultsText}` }
      ],
      temperature: 0.5,
      maxTokens: 1024
    })

    return response.content
  }

  // ── Task cancellation ─────────────────────────────────────────────────

  cancelTask(taskId: string): boolean {
    const controller = this.activeTasks.get(taskId)
    if (controller) {
      controller.abort()
      this.activeTasks.delete(taskId)
      log.info({ taskId }, 'Task cancelled')
      return true
    }
    return false
  }

  cancelAll(): void {
    for (const [taskId, controller] of this.activeTasks) {
      controller.abort()
      log.info({ taskId }, 'Task cancelled (cancelAll)')
    }
    this.activeTasks.clear()
  }

  // ── Cleanup ───────────────────────────────────────────────────────────

  dispose(): void {
    this.cancelAll()
    this.bus.dispose()
  }

  // ── Internal helpers ──────────────────────────────────────────────────

  /**
   * Rebuild the PlanExecutor with a fresh assignToManager callback that
   * delegates each step to the corresponding ManagerAgent.
   */
  private rebuildPlanExecutor(): void {
    this.planExecutor = new PlanExecutor(
      async (step: TaskStep, completedResults: Map<string, StepResult>): Promise<StepResult> => {
        return this.executeStep(step, completedResults)
      },
      this.bus
    )
  }

  /**
   * Execute a single plan step by delegating to the assigned manager.
   */
  private async executeStep(
    step: TaskStep,
    completedResults: Map<string, StepResult>
  ): Promise<StepResult> {
    const startTime = Date.now()
    const manager = this.managers.get(step.assignTo)

    if (!manager) {
      return {
        stepId: step.id,
        status: 'failed',
        output: `未找到 Manager: ${step.assignTo}`,
        agentName: step.assignTo,
        durationMs: 0,
        tokenUsage: { prompt: 0, completion: 0 }
      }
    }

    // 在任务执行前注入 agent 记忆上下文
    this.injectMemoryIntoManager(manager, '')

    const taskId = randomUUID()
    const abortController = new AbortController()
    this.activeTasks.set(taskId, abortController)

    try {
      // Build context with relevant previous step outputs
      const previousOutputs: Record<string, string> = {}
      for (const depId of step.dependsOn) {
        const dep = completedResults.get(depId)
        if (dep) {
          previousOutputs[depId] = dep.output
        }
      }

      const task: AgentTask = {
        id: taskId,
        type: manager.config.name,
        description: step.description,
        input: { previousOutputs, expectedOutput: step.expectedOutput },
        priority: step.priority === 'high' ? 8 : step.priority === 'medium' ? 5 : 3,
        abortController
      }

      const context: AgentContext = {
        userId: this.userId,
        workspaceId: '',
        conversationId: '',
        llmClient: this.executorClient,
        memories: [],
        abortSignal: abortController.signal,
        toolRegistry: this.toolRegistry,
        onProgress: (event) => {
          this.bus.emit({
            type: 'task.progress',
            agentName: event.agentName,
            taskId,
            data: event,
            timestamp: Date.now()
          })
          emitToRenderer(IPC.EVENT_TOOL_PROGRESS, event)
        }
      }

      const result = await this.limiter.run(() =>
        manager.executeSelfOrDelegate(task, context)
      )

      return {
        stepId: step.id,
        status: result.status === 'completed' ? 'completed' : 'failed',
        output: result.output,
        agentName: manager.config.name,
        durationMs: Date.now() - startTime,
        tokenUsage: {
          prompt: result.usage?.promptTokens ?? 0,
          completion: result.usage?.completionTokens ?? 0
        }
      }
    } catch (err: any) {
      return {
        stepId: step.id,
        status: 'failed',
        output: err instanceof Error ? err.message : String(err),
        agentName: manager.config.name,
        durationMs: Date.now() - startTime,
        tokenUsage: { prompt: 0, completion: 0 }
      }
    } finally {
      this.activeTasks.delete(taskId)
    }
  }
}
