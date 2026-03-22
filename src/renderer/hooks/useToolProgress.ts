import { useState, useCallback } from 'react'
import { useIpcEvent } from './useIpcEvent'
import { IPC } from '../../shared/ipcChannels'

export interface ToolProgressEvent {
  taskId: string
  agentName: string
  round: number
  totalRounds: number
  toolName: string
  toolArgs: Record<string, unknown>
  status: 'calling' | 'executed' | 'error'
  result?: string
  error?: string
}

export function useToolProgress(taskId?: string) {
  const [events, setEvents] = useState<ToolProgressEvent[]>([])

  useIpcEvent<ToolProgressEvent>(IPC.EVENT_TOOL_PROGRESS, useCallback((event) => {
    if (!taskId || event.taskId === taskId) {
      setEvents(prev => [...prev, event])
    }
  }, [taskId]))

  const clear = () => setEvents([])

  return { events, clear }
}
