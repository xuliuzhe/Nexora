/**
 * @deprecated 由 TraceLogger 取代。保留用于向后兼容，将在下个大版本移除。
 */
import { BrowserWindow, ipcMain } from 'electron'
import { AgentLogger } from '../agent/AgentLogger'
import { IPC } from '../../shared/ipcChannels'

export function registerAgentLogBridge(): void {
  // Real-time: forward new log entries to renderer
  AgentLogger.onLog((entry) => {
    try {
      const windows = BrowserWindow.getAllWindows()
      for (const win of windows) {
        if (!win.isDestroyed()) {
          win.webContents.send(IPC.EVENT_AGENT_LOG, entry)
        }
      }
    } catch {
      // Not in Electron environment (tests, etc.)
    }
  })

  // Request all logs for an agent (or all agents if no name given)
  ipcMain.handle(IPC.AGENT_LOG_LIST, async (_event, agentName?: string) => {
    if (agentName) return AgentLogger.getLogs(agentName)
    return AgentLogger.getAllLogs()
  })

  // Get list of agent names that have logs
  ipcMain.handle(IPC.AGENT_LOG_NAMES, async () => {
    return AgentLogger.getAgentNames()
  })

  // Clear logs
  ipcMain.handle(IPC.AGENT_LOG_CLEAR, async (_event, agentName?: string) => {
    AgentLogger.clear(agentName)
  })
}
