import type { AgentEvent, AgentEventType } from './types'
import { EventEmitter } from 'events'
import { createChildLogger } from '../logger'

const log = createChildLogger('agent-bus')

export class AgentBus {
  private emitter = new EventEmitter()
  private listenerMap = new Map<string, Set<(...args: any[]) => void>>()

  emit(event: AgentEvent): void {
    this.emitter.emit(event.type, event)
    this.emitter.emit(`agent:${event.agentName}`, event)
    this.emitter.emit(`task:${event.taskId}`, event)
  }

  on(type: AgentEventType | string, handler: (event: AgentEvent) => void): void {
    this.emitter.on(type, handler)
    if (!this.listenerMap.has(type)) this.listenerMap.set(type, new Set())
    this.listenerMap.get(type)!.add(handler)
  }

  off(type: string, handler: (event: AgentEvent) => void): void {
    this.emitter.off(type, handler)
    this.listenerMap.get(type)?.delete(handler)
  }

  waitForTask(taskId: string, timeoutMs = 60_000): Promise<AgentEvent> {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.off(`task:${taskId}`, handler)
        reject(new Error(`Task ${taskId} timed out after ${timeoutMs}ms`))
      }, timeoutMs)

      const handler = (event: AgentEvent) => {
        if (event.type === 'task.completed' || event.type === 'task.failed' || event.type === 'task.cancelled') {
          clearTimeout(timer)
          this.off(`task:${taskId}`, handler)
          resolve(event)
        }
      }
      this.on(`task:${taskId}`, handler)
    })
  }

  cleanupTask(taskId: string): void {
    const key = `task:${taskId}`
    const listeners = this.listenerMap.get(key)
    if (listeners) {
      for (const fn of listeners) this.emitter.off(key, fn)
      this.listenerMap.delete(key)
    }
  }

  dispose(): void {
    this.emitter.removeAllListeners()
    this.listenerMap.clear()
    log.info('AgentBus disposed')
  }

  getListenerCount(): number {
    return this.emitter.listenerCount('task.completed')
      + this.emitter.listenerCount('task.failed')
  }
}
