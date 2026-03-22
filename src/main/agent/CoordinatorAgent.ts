import type { AgentContext, AgentTask, AgentTaskResult } from './types'
import { AgentBus } from './AgentBus'
import { AgentRegistry } from './AgentRegistry'
import { IntentClassifier, type IntentResult } from './IntentClassifier'
import { ConcurrencyLimiter } from './ConcurrencyLimiter'
import { TaskDispatcher } from './TaskDispatcher'
import { TaskCollector } from './TaskCollector'
import type { LLMClient } from '../llm/types'
import type { WorkerPool } from '../worker/WorkerPool'
import { randomUUID } from 'crypto'
import { createChildLogger } from '../logger'
import type { ToolRegistry } from '../tool/ToolRegistry'
import { emitToRenderer } from '../bridge/eventEmitter'
import { IPC } from '../../shared/ipcChannels'

const log = createChildLogger('coordinator')

export class CoordinatorAgent {
  readonly userId: string
  readonly bus: AgentBus
  readonly registry: AgentRegistry
  private classifier: IntentClassifier
  private limiter: ConcurrencyLimiter
  private routerClient: LLMClient
  private executorClient: LLMClient
  private activeTasks = new Map<string, AbortController>()
  private dispatcher: TaskDispatcher
  private collector: TaskCollector
  private workerPool?: WorkerPool
  private toolRegistry?: ToolRegistry

  constructor(
    userId: string,
    routerClient: LLMClient,
    executorClient: LLMClient
  ) {
    this.userId = userId
    this.bus = new AgentBus()
    this.registry = new AgentRegistry()
    this.routerClient = routerClient
    this.executorClient = executorClient
    this.limiter = new ConcurrencyLimiter(3)
    this.classifier = new IntentClassifier(routerClient, '')
    this.dispatcher = new TaskDispatcher(this.registry, routerClient)
    this.collector = new TaskCollector(executorClient)
  }

  refreshClassifier(): void {
    this.classifier = new IntentClassifier(
      this.routerClient,
      this.registry.listDescriptions()
    )
  }

  setWorkerPool(pool: WorkerPool): void {
    this.workerPool = pool
  }

  setToolRegistry(registry: ToolRegistry): void {
    this.toolRegistry = registry
  }

  async handleMessage(message: string, context: AgentContext): Promise<string> {
    log.info({ userId: this.userId, msgLen: message.length }, 'Handling message')

    const intent = await this.classifier.classify(message)
    log.debug({ intent: intent.type, agent: intent.agentName }, 'Intent classified')

    if (intent.type === 'quick_answer') {
      return this.quickAnswer(message, context)
    }

    if (intent.type === 'multi_agent') {
      return this.executeMultiAgent(message, context)
    }

    return this.executeSingleAgent(message, intent, context)
  }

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

  private async executeSingleAgent(
    message: string, intent: IntentResult, context: AgentContext
  ): Promise<string> {
    const agent = intent.agentName
      ? this.registry.get(intent.agentName)
      : this.registry.getDefault()

    if (!agent) {
      log.warn({ intent }, 'No agent found, falling back to quick answer')
      return this.quickAnswer(message, context)
    }

    const taskId = randomUUID()
    const abortController = new AbortController()
    this.activeTasks.set(taskId, abortController)

    try {
      const task: AgentTask = {
        id: taskId,
        type: agent.config.name,
        description: message,
        input: {},
        priority: 5,
        abortController
      }

      const result = await this.limiter.run(() =>
        agent.execute(task, {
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

  dispose(): void {
    this.cancelAll()
    this.bus.dispose()
  }

  private async executeMultiAgent(message: string, context: AgentContext): Promise<string> {
    const tasks = await this.dispatcher.dispatch(message, context)
    const results = await this.executeTasksTopological(tasks, context)
    return this.collector.summarize(results, context)
  }

  private async executeTasksTopological(
    tasks: AgentTask[], context: AgentContext
  ): Promise<AgentTaskResult[]> {
    const results: AgentTaskResult[] = []
    const completed = new Set<string>()

    while (completed.size < tasks.length) {
      const ready = tasks.filter(t =>
        !completed.has(t.id) &&
        (t.dependsOn ?? []).every(dep => completed.has(dep))
      )

      if (ready.length === 0 && completed.size < tasks.length) {
        throw new Error('Circular dependency detected')
      }

      const batchResults = await Promise.all(
        ready.map(task => this.executeSingleTask(task, context))
      )

      for (const result of batchResults) {
        results.push(result)
        completed.add(result.taskId)

        if (result.status === 'needs_collaboration' && result.collaborationRequest) {
          const collabResult = await this.handleCollaboration(result, context)
          if (collabResult) results.push(collabResult)
        }
      }
    }

    return results
  }

  private async executeSingleTask(task: AgentTask, context: AgentContext): Promise<AgentTaskResult> {
    const agent = this.registry.get(task.type)
    if (!agent) {
      return {
        taskId: task.id, agentName: task.type,
        status: 'failed', output: `未找到 Agent: ${task.type}`,
        summary: `Agent ${task.type} 不存在`, durationMs: 0
      }
    }

    const executeCtx: AgentContext = {
      ...context,
      llmClient: this.executorClient,
      abortSignal: context.abortSignal,
      toolRegistry: this.toolRegistry,
      onProgress: (event) => {
        this.bus.emit({
          type: 'task.progress',
          agentName: event.agentName,
          taskId: task.id,
          data: event,
          timestamp: Date.now()
        })
        emitToRenderer(IPC.EVENT_TOOL_PROGRESS, event)
      }
    }

    if (agent.config.execution === 'worker' && this.workerPool) {
      return this.workerPool.run(agent, task, executeCtx)
    }
    return this.limiter.run(() => agent.execute(task, executeCtx))
  }

  private async handleCollaboration(
    result: AgentTaskResult, context: AgentContext
  ): Promise<AgentTaskResult | null> {
    const req = result.collaborationRequest!
    const targetAgent = this.registry.get(req.targetAgent)
    if (!targetAgent) return null

    const collabTask: AgentTask = {
      id: `${result.taskId}-collab`,
      type: req.targetAgent,
      description: req.message,
      input: req.context,
      priority: 8,
      parentTaskId: result.taskId
    }
    return targetAgent.execute(collabTask, {
      ...context,
      llmClient: this.executorClient
    })
  }
}
