import { Worker } from 'worker_threads'
import { resolve } from 'path'
import type { WorkerRequest, WorkerResponse, WorkerResult, WorkerExecuteRequest, WorkerToolRequest } from './WorkerProtocol'
import type { SubAgent } from '../agent/SubAgent'
import type { AgentTask, AgentTaskResult, AgentContext, ToolProgressEvent } from '../agent/types'
import type { ToolRegistry } from '../tool/ToolRegistry'
import { createChildLogger } from '../logger'

const log = createChildLogger('worker-pool')

interface PooledWorker {
  worker: Worker
  busy: boolean
}

export class WorkerPool {
  private workers: PooledWorker[] = []
  private queue: Array<{
    request: WorkerExecuteRequest
    resolve: (result: AgentTaskResult) => void
    reject: (err: Error) => void
  }> = []
  private llmConfig: { provider: string; apiKeys: string[]; baseUrl: string; model: string }
  private poolSize: number
  private workerPath: string
  private toolRegistry?: ToolRegistry
  private progressHandler?: (event: ToolProgressEvent) => void

  constructor(
    poolSize: number = 3,
    llmConfig: { provider: string; apiKeys: string[]; baseUrl: string; model: string },
    workerPath?: string,
    toolRegistry?: ToolRegistry
  ) {
    this.poolSize = poolSize
    this.llmConfig = llmConfig
    this.workerPath = workerPath ?? resolve(__dirname, 'lib', 'AgentWorkerEntry.js')
    this.toolRegistry = toolRegistry
  }

  setProgressHandler(handler: (event: ToolProgressEvent) => void): void {
    this.progressHandler = handler
  }

  /** Initialize the worker threads. Must be called before run(). */
  start(): void {
    for (let i = 0; i < this.poolSize; i++) {
      const worker = new Worker(this.workerPath)
      this.workers.push({ worker, busy: false })
      log.info({ workerId: i }, 'Worker thread created')
    }
  }

  async run(agent: SubAgent, task: AgentTask, context: AgentContext): Promise<AgentTaskResult> {
    const toolDefs = (this.toolRegistry && agent.config.tools)
      ? this.toolRegistry.getDefinitions(agent.config.tools)
      : []

    const request: WorkerExecuteRequest = {
      type: 'execute',
      taskId: task.id,
      agentName: agent.config.name,
      agentConfig: {
        name: agent.config.name,
        description: agent.config.description,
        systemPrompt: agent.config.systemPrompt,
        capabilities: agent.config.capabilities,
        execution: agent.config.execution,
        tools: agent.config.tools,
        maxToolRounds: agent.config.maxToolRounds
      },
      task: {
        id: task.id,
        type: task.type,
        description: task.description,
        input: task.input,
        priority: task.priority
      },
      context: {
        userId: context.userId,
        conversationId: context.conversationId,
        memories: context.memories,
        toolDefinitions: toolDefs.length > 0 ? toolDefs : undefined
      },
      llmConfig: this.llmConfig
    }

    return new Promise((resolve, reject) => {
      const idle = this.workers.find(w => !w.busy)
      if (idle) {
        this.executeOnWorker(idle, request, resolve, reject)
      } else {
        this.queue.push({ request, resolve, reject })
        log.debug({ queueSize: this.queue.length }, 'Task queued for worker')
      }
    })
  }

  private executeOnWorker(
    pooled: PooledWorker,
    request: WorkerExecuteRequest,
    resolve: (result: AgentTaskResult) => void,
    reject: (err: Error) => void
  ): void {
    pooled.busy = true

    const onMessage = (response: WorkerResponse) => {
      if (response.taskId !== request.taskId) return

      if (response.type === 'result') {
        pooled.worker.off('message', onMessage)
        pooled.worker.off('error', onError)
        pooled.busy = false
        this.processQueue()

        const result = response.data as WorkerResult
        resolve({
          taskId: result.taskId,
          agentName: result.agentName,
          status: result.status,
          output: result.output,
          summary: result.summary,
          usage: result.usage,
          durationMs: result.durationMs
        })
      } else if (response.type === 'error') {
        pooled.worker.off('message', onMessage)
        pooled.worker.off('error', onError)
        pooled.busy = false
        this.processQueue()
        reject(new Error(response.data?.message ?? 'Worker error'))
      } else if (response.type === 'tool_request') {
        this.handleToolRequest(pooled.worker, response as WorkerToolRequest)
      } else if (response.type === 'progress') {
        this.progressHandler?.(response.data)
      }
    }

    const onError = (err: Error) => {
      pooled.worker.off('message', onMessage)
      pooled.busy = false
      this.processQueue()
      reject(err)
    }

    pooled.worker.on('message', onMessage)
    pooled.worker.once('error', onError)
    pooled.worker.postMessage(request)
  }

  private async handleToolRequest(worker: Worker, req: WorkerToolRequest): Promise<void> {
    const executor = this.toolRegistry?.get(req.toolName)
    const result = executor
      ? await executor.execute(req.toolArgs, { workingDir: process.cwd(), timeout: 30_000 })
      : { success: false, output: `未知工具: ${req.toolName}` }

    worker.postMessage({
      type: 'tool_response',
      taskId: req.taskId,
      callId: req.callId,
      result
    })
  }

  private processQueue(): void {
    if (this.queue.length === 0) return
    const idle = this.workers.find(w => !w.busy)
    if (!idle) return
    const next = this.queue.shift()!
    this.executeOnWorker(idle, next.request, next.resolve, next.reject)
  }

  getStatus(): { total: number; busy: number; queued: number } {
    return {
      total: this.workers.length,
      busy: this.workers.filter(w => w.busy).length,
      queued: this.queue.length
    }
  }

  async dispose(): Promise<void> {
    for (const { worker } of this.workers) {
      await worker.terminate()
    }
    this.workers = []
    this.queue = []
    log.info('WorkerPool disposed')
  }
}
