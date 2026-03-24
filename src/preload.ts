import { contextBridge, ipcRenderer } from 'electron'
import type { AgentActivityEvent } from './main/bridge/agentEventRelay'

contextBridge.exposeInMainWorld('electronAPI', {
  invoke: (channel: string, ...args: unknown[]) => ipcRenderer.invoke(channel, ...args),
  on: (channel: string, callback: (...args: unknown[]) => void) => {
    const handler = (_event: Electron.IpcRendererEvent, ...args: unknown[]) => callback(...args)
    ipcRenderer.on(channel, handler)
    return () => ipcRenderer.removeListener(channel, handler)
  },
  onAgentActivity: (callback: (event: AgentActivityEvent) => void) => {
    const handler = (_event: Electron.IpcRendererEvent, data: AgentActivityEvent) => callback(data)
    ipcRenderer.on('event:agent:activity', handler)
    return () => ipcRenderer.removeListener('event:agent:activity', handler)
  },
  offAgentActivity: () => {
    ipcRenderer.removeAllListeners('event:agent:activity')
  }
})
