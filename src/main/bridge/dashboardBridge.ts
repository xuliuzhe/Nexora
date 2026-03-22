import { ipcMain } from 'electron'
import { IPC } from '../../shared/ipcChannels'
import type { BridgeDeps } from './types'

export function registerDashboardBridge(deps: BridgeDeps) {
  ipcMain.handle(IPC.DASHBOARD_STATS, async () => {
    const users = deps.user.list()
    const todayLogs = deps.taskLog.getToday()
    const completed = todayLogs.filter((l: any) => l.status === 'completed').length
    const failed = todayLogs.filter((l: any) => l.status === 'failed').length
    const costSummary = deps.costTracker.getTodaySummary()
    return {
      onlineUsers: deps.sessionManager.getActiveCount(),
      totalUsers: users.length,
      activeTasks: todayLogs.filter((l: any) => l.status === 'running').length,
      completedToday: completed,
      failedToday: failed,
      successRate: todayLogs.length > 0 ? Math.round(completed / todayLogs.length * 100) : 100,
      channels: Object.entries(deps.channelManager.getStatus())
        .map(([name, status]) => ({ name, status })),
      todayTokens: costSummary.totalPromptTokens + costSummary.totalCompletionTokens
    }
  })

  ipcMain.handle(IPC.HEALTH_CHECK, async () => ({
    status: 'ok',
    uptime: process.uptime(),
    memory: process.memoryUsage(),
    channels: deps.channelManager.getStatus()
  }))
}
