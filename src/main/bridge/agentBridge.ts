import { ipcMain } from 'electron'
import { IPC } from '../../shared/ipcChannels'
import type { BridgeDeps } from './types'

export function registerAgentBridge(deps: BridgeDeps) {
  ipcMain.handle(IPC.AGENT_LIST, async () => deps.agentConfig.getGlobal())

  ipcMain.handle(IPC.AGENT_CONFIG_GET, async (_e, id: string) => deps.agentConfig.getById(id))

  ipcMain.handle(IPC.AGENT_CONFIG_CREATE, async (_e, data: any) => deps.agentConfig.create(data))

  ipcMain.handle(IPC.AGENT_CONFIG_UPDATE, async (_e, id: string, data: any) => {
    deps.agentConfig.update(id, data)
    return { success: true }
  })

  ipcMain.handle(IPC.AGENT_CONFIG_DELETE, async (_e, id: string) => {
    deps.agentConfig.delete(id)
    return { success: true }
  })

  ipcMain.handle(IPC.AGENT_TEMPLATE_LIST, async () => deps.agentConfig.getTemplates())
}
