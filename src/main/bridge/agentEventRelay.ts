import { BrowserWindow } from 'electron'
import type { AgentBus } from '../agent/AgentBus'
import type { AgentEvent } from '../agent/types'
import { IPC } from '../../shared/ipcChannels'
import type { AgentActivityEvent } from '../../shared/ipcChannels'

export type { AgentActivityEvent }

/** Map from event type to activity status */
const EVENT_STATUS_MAP: Record<string, AgentActivityEvent['status']> = {
  'task.assign': 'working',
  'task.started': 'working',
  'task.progress': 'working',
  'task.completed': 'completed',
  'task.failed': 'error',
  'task.cancelled': 'idle',
  'task.report': 'completed',
  'collaboration.request': 'collaborating',
  'collaboration.response': 'idle',
  'collab.request': 'collaborating',
  'collab.data': 'collaborating',
  'collab.response': 'idle',
}

/** Infer the role from the agent name using topology naming conventions */
function inferRole(agentName: string): AgentActivityEvent['role'] {
  if (agentName === 'bus') return 'router'
  if (agentName.startsWith('director')) return 'router'
  if (agentName.endsWith('_mgr') || agentName.endsWith('Manager')) return 'router'
  return 'executor'
}

function transformEvent(event: AgentEvent, bus: AgentBus): AgentActivityEvent | null {
  // Skip broadcast events from the bus itself with no meaningful agent
  if (event.target === '*' && event.agentName === 'bus') return null

  const status = EVENT_STATUS_MAP[event.type]
  if (status === undefined) return null

  // Try to get role from hierarchy registry first, fall back to name heuristics
  const relation = bus.getRelation(event.agentName)
  const role: AgentActivityEvent['role'] = relation?.layer
    ? (relation.layer === 'worker' ? 'executor' : 'router')
    : inferRole(event.agentName)

  // Extract description from event data if available
  let description: string | undefined
  let roomId: string | undefined
  if (event.data && typeof event.data === 'object') {
    const d = event.data as Record<string, unknown>
    if (typeof d.description === 'string') description = d.description
    if (typeof d.task === 'object' && d.task !== null) {
      const task = d.task as Record<string, unknown>
      if (typeof task.description === 'string') description = task.description
    }
    if (typeof d.roomId === 'string') roomId = d.roomId
    if (typeof d.conversationId === 'string') roomId = d.conversationId
  }

  return {
    agentName: event.agentName,
    role,
    status,
    eventType: event.type,
    taskId: event.taskId,
    roomId,
    description,
    timestamp: event.timestamp,
  }
}

/**
 * Register a wildcard listener on the given AgentBus that forwards all
 * relevant agent events to all renderer windows via IPC.
 *
 * Call this inside directorFactory (once per new AgentBus instance).
 */
export function registerAgentEventRelay(bus: AgentBus): void {
  bus.on('*', (event: AgentEvent) => {
    const activity = transformEvent(event, bus)
    if (!activity) return

    try {
      const windows = BrowserWindow.getAllWindows()
      for (const win of windows) {
        if (!win.isDestroyed()) {
          win.webContents.send(IPC.EVENT_AGENT_ACTIVITY, activity)
        }
      }
    } catch {
      // Not in Electron environment (tests, etc.)
    }
  })
}
