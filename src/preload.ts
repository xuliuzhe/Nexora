import { contextBridge, ipcRenderer } from 'electron'
import type { AgentActivityEvent } from './main/bridge/agentEventRelay'
import type { AgentLogEntry } from './main/agent/AgentLogger'

contextBridge.exposeInMainWorld('electronAPI', {
  invoke: (channel: string, ...args: unknown[]) => ipcRenderer.invoke(channel, ...args),
  on: (channel: string, callback: (...args: unknown[]) => void) => {
    const handler = (_event: Electron.IpcRendererEvent, ...args: unknown[]) => callback(...args)
    ipcRenderer.on(channel, handler)
    return () => ipcRenderer.removeListener(channel, handler)
  },
  off: (channel: string, callback?: (...args: unknown[]) => void) => {
    if (callback) {
      ipcRenderer.removeListener(channel, callback)
    } else {
      ipcRenderer.removeAllListeners(channel)
    }
  },
  onAgentActivity: (callback: (event: AgentActivityEvent) => void) => {
    const handler = (_event: Electron.IpcRendererEvent, data: AgentActivityEvent) => callback(data)
    ipcRenderer.on('event:agent:activity', handler)
    return () => ipcRenderer.removeListener('event:agent:activity', handler)
  },
  offAgentActivity: () => {
    ipcRenderer.removeAllListeners('event:agent:activity')
  },
  onAgentLog: (callback: (entry: AgentLogEntry) => void) => {
    const handler = (_event: Electron.IpcRendererEvent, data: AgentLogEntry) => callback(data)
    ipcRenderer.on('event:agent:log', handler)
    return () => ipcRenderer.removeListener('event:agent:log', handler)
  },
  offAgentLog: () => {
    ipcRenderer.removeAllListeners('event:agent:log')
  }
})
