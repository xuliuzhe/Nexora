import { BaseAgent } from './BaseAgent'
import type { WorkerAgent } from './WorkerAgent'
import type { AgentConfig, AgentContext, AgentTask, AgentTaskResult } from './types'
import type { AgentBus } from './AgentBus'
import { randomUUID } from 'crypto'

export interface ManagerAgentOptions {
  directorName: string
}

export class ManagerAgent extends BaseAgent {
  public readonly directorName: string
  public readonly layer = 'manager' as const
  private workers = new Map<string, WorkerAgent>()

  constructor(config: AgentConfig, bus: AgentBus, options: ManagerAgentOptions) {
    super(config, bus)
    this.directorName = options.directorName
  }

  registerWorker(worker: WorkerAgent): void {
    this.workers.set(worker.config.name, worker)
  }

  getWorker(name: string): WorkerAgent | undefined {
    return this.workers.get(name)
  }

  listWorkers(): WorkerAgent[] {
    return Array.from(this.workers.values())
  }

  /**
   * Delegate a task to a specific named worker.
   * Emits task.assign before execution and task.report after.
   */
  async delegateToWorker(
    workerName: string,
    task: AgentTask,
    context: AgentContext
  ): Promise<AgentTaskResult> {
    const worker = this.workers.get(workerName)
    if (!worker) {
      throw new Error(`Worker not found: ${workerName}`)
    }

    this.bus.emit({
      type: 'task.assign',
      agentName: this.config.name,
      taskId: task.id,
      source: this.config.name,
      target: workerName,
      data: { task },
      timestamp: Date.now()
    })

    const result = await worker.execute(task, context)

    this.bus.emit({
      type: 'task.report',
      agentName: workerName,
      taskId: task.id,
      source: workerName,
      target: this.config.name,
      data: { result },
      timestamp: Date.now()
    })

    return result
  }

  /**
   * If workers are available, delegate to the first one.
   * Otherwise, fall back to executing the task directly (BaseAgent.execute).
   * This handles cases like DataManager where no workers exist in Phase 1.
   */
  async executeSelfOrDelegate(
    task: AgentTask,
    context: AgentContext
  ): Promise<AgentTaskResult> {
    const workerList = this.listWorkers()
    if (workerList.length > 0) {
      return this.delegateToWorker(workerList[0].config.name, task, context)
    }
    return this.execute(task, context)
  }

  /**
   * Request collaboration from a peer manager.
   * Emits collab.request and waits for a matching collab.response.
   * Cleans up the listener on both resolve and reject to prevent memory leaks.
   */
  async requestCollaboration(
    peerName: string,
    request: { type: string; payload: unknown },
    timeoutMs = 120_000
  ): Promise<unknown> {
    const collabId = randomUUID()

    return new Promise((resolve, reject) => {
      let timer: ReturnType<typeof setTimeout> | undefined

      const handler = (event: any) => {
        const data = event.data as { collabId?: string } | undefined
        if (data?.collabId !== collabId) return

        cleanup()
        resolve(event.data)
      }

      const cleanup = () => {
        if (timer !== undefined) {
          clearTimeout(timer)
          timer = undefined
        }
        this.bus.off('collab.response', handler)
      }

      timer = setTimeout(() => {
        cleanup()
        reject(new Error(`requestCollaboration timed out after ${timeoutMs}ms (peer: ${peerName})`))
      }, timeoutMs)

      this.bus.on('collab.response', handler)

      this.bus.emit({
        type: 'collab.request',
        agentName: this.config.name,
        taskId: '',
        source: this.config.name,
        target: peerName,
        data: { collabId, request },
        timestamp: Date.now()
      })
    })
  }
}
