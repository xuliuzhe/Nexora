import { ipcMain, BrowserWindow } from 'electron'
import { IPC } from '../../shared/ipcChannels'
import type { TraceLogger } from '../log/TraceLogger'
import type { createTraceRepo } from '../database/repositories/traceRepo'
import type { createSpanRepo } from '../database/repositories/spanRepo'

interface TraceBridgeDeps {
  traceRepo: ReturnType<typeof createTraceRepo>
  spanRepo: ReturnType<typeof createSpanRepo>
  traceLogger: TraceLogger
}

export function registerTraceBridge(deps: TraceBridgeDeps): void {
  const { traceRepo, spanRepo, traceLogger } = deps

  traceLogger.onSpanUpdate((span) => {
    try { for (const win of BrowserWindow.getAllWindows()) { if (!win.isDestroyed()) win.webContents.send(IPC.EVENT_SPAN_UPDATE, span) } } catch {}
  })
  traceLogger.onTraceUpdate((trace) => {
    try { for (const win of BrowserWindow.getAllWindows()) { if (!win.isDestroyed()) win.webContents.send(IPC.EVENT_TRACE_UPDATE, trace) } } catch {}
  })

  ipcMain.handle(IPC.TRACE_LIST, async (_e, filter?: any) => traceRepo.list(filter ?? {}))
  ipcMain.handle(IPC.TRACE_GET, async (_e, traceId: string) => {
    const trace = traceRepo.getById(traceId)
    if (!trace) return null
    const spans = spanRepo.listByTrace(traceId)
    return { trace, spans }
  })
  ipcMain.handle(IPC.SPAN_DETAIL, async (_e, spanId: string) => spanRepo.getById(spanId) ?? null)
  ipcMain.handle(IPC.COST_ANALYSIS, async (_e, workspaceId?: string) => traceRepo.costSummary(workspaceId))
  ipcMain.handle(IPC.TRACE_EXPORT, async (_e, filter?: any) => {
    const traces = traceRepo.list({ workspaceId: filter?.workspaceId, limit: filter?.limit ?? 500 })
    const result = traces.map(t => ({ ...t, spans: spanRepo.listByTrace(t.id) }))
    return JSON.stringify(result, null, 2)
  })
}
