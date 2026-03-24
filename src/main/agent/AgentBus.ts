import type { AgentEvent, AgentEventType } from './types'
import { EventEmitter } from 'events'
import { createChildLogger } from '../logger'

const log = createChildLogger('agent-bus')

export interface AgentRelation {
  name: string
  layer: 'director' | 'manager' | 'worker'
  superior?: string
  subordinates: string[]
  peers: string[]
}

export class AgentBus {
  private emitter = new EventEmitter()
  private listenerMap = new Map<string, Set<(...args: any[]) => void>>()
  private hierarchyMap = new Map<string, AgentRelation>()

  emit(event: AgentEvent): void {
    this.emitter.emit(event.type, event)
    this.emitter.emit(`agent:${event.agentName}`, event)
    this.emitter.emit(`task:${event.taskId}`, event)
    this.emitter.emit('*', event)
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

  // ── 层级拓扑 ─────────────────────────────────────────────────────────────

  registerHierarchy(relations: AgentRelation[]): void {
    for (const rel of relations) {
      this.hierarchyMap.set(rel.name, rel)
    }
  }

  getRelation(agentName: string): AgentRelation | undefined {
    return this.hierarchyMap.get(agentName)
  }

  /** 仅当 event.source 等于 agentName 的上级时才触发 handler */
  onFromSuperior(agentName: string, handler: (event: AgentEvent) => void): void {
    const wildcardHandler = (event: AgentEvent) => {
      const rel = this.hierarchyMap.get(agentName)
      if (!rel?.superior) return
      if (event.source === rel.superior) handler(event)
    }
    this.emitter.on('*', wildcardHandler)
    if (!this.listenerMap.has('*')) this.listenerMap.set('*', new Set())
    this.listenerMap.get('*')!.add(wildcardHandler)
  }

  /** 仅当 event.source 是 agentName 的某个下属时才触发 handler */
  onFromSubordinate(agentName: string, handler: (event: AgentEvent) => void): void {
    const wildcardHandler = (event: AgentEvent) => {
      const rel = this.hierarchyMap.get(agentName)
      if (!rel || rel.subordinates.length === 0) return
      if (event.source !== undefined && rel.subordinates.includes(event.source)) handler(event)
    }
    this.emitter.on('*', wildcardHandler)
    if (!this.listenerMap.has('*')) this.listenerMap.set('*', new Set())
    this.listenerMap.get('*')!.add(wildcardHandler)
  }

  /** 仅当 event.source 是 agentName 的某个同级时才触发 handler */
  onFromPeer(agentName: string, handler: (event: AgentEvent) => void): void {
    const wildcardHandler = (event: AgentEvent) => {
      const rel = this.hierarchyMap.get(agentName)
      if (!rel || rel.peers.length === 0) return
      if (event.source !== undefined && rel.peers.includes(event.source)) handler(event)
    }
    this.emitter.on('*', wildcardHandler)
    if (!this.listenerMap.has('*')) this.listenerMap.set('*', new Set())
    this.listenerMap.get('*')!.add(wildcardHandler)
  }

  /** 向所有监听者广播事件（target='*'）*/
  broadcast(eventType: AgentEventType, data: unknown): void {
    const event: AgentEvent = {
      type: eventType,
      agentName: 'bus',
      taskId: '',
      data,
      timestamp: Date.now(),
      target: '*',
    }
    this.emit(event)
  }
}
