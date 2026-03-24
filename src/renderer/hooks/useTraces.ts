import { useCallback } from 'react'
import { useIpc } from './useIpc'
import { IPC } from '../../shared/ipcChannels'

export function useTraceList(filter?: any) {
  return useIpc<any[]>(IPC.TRACE_LIST, filter)
}

export function useTraceDetail(traceId: string | undefined) {
  return useIpc<any>(traceId ? IPC.TRACE_GET : (null as any), traceId)
}

export function useCostAnalysis(workspaceId?: string) {
  return useIpc<any>(IPC.COST_ANALYSIS, workspaceId)
}

export function useTraceActions() {
  const exportTraces = useCallback(async (filter?: any) => {
    return window.electronAPI.invoke(IPC.TRACE_EXPORT, filter) as Promise<string>
  }, [])
  return { exportTraces }
}
