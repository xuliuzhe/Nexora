import { ipcMain } from 'electron'
import { IPC } from '../../shared/ipcChannels'
import type { BridgeDeps } from './types'

export function registerLogBridge(deps: BridgeDeps) {
  ipcMain.handle(IPC.LOG_LIST, async (_e, userId?: string) => {
    if (userId) return deps.taskLog.getByUserId(userId, 100)
    return deps.taskLog.getToday()
  })

  ipcMain.handle(IPC.LOG_COST_SUMMARY, async () => {
    return deps.costTracker.getTodaySummary()
  })
}
