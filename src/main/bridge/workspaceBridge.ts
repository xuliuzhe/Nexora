import { ipcMain } from 'electron'
import { IPC } from '../../shared/ipcChannels'
import type { BridgeDeps } from './types'

export function registerWorkspaceBridge(deps: BridgeDeps) {
  ipcMain.handle(IPC.WORKSPACE_LIST, async (_e, userId: string) => {
    return deps.workspace.getByUserId(userId)
  })

  ipcMain.handle(IPC.WORKSPACE_CREATE, async (_e, data: { userId: string; name: string; description?: string }) => {
    return deps.workspace.create(data.userId, data.name, data.description)
  })

  ipcMain.handle(IPC.WORKSPACE_UPDATE, async (_e, id: string, data: { name?: string; description?: string }) => {
    deps.workspace.update(id, data)
    return { success: true }
  })

  ipcMain.handle(IPC.WORKSPACE_DELETE, async (_e, id: string) => {
    return deps.workspace.delete(id)
  })

  ipcMain.handle(IPC.WORKSPACE_GET_DEFAULT, async (_e, userId: string) => {
    return deps.workspace.getDefaultForUser(userId)
  })

  ipcMain.handle(IPC.WORKSPACE_STATS, async (_e, workspaceId: string) => {
    return deps.workspace.getStats(workspaceId)
  })

  ipcMain.handle(IPC.WORKSPACE_ADMIN_OVERVIEW, async () => {
    const users = deps.user.list()
    return users.map((user: any) => {
      const workspaces = deps.workspace.getByUserId(user.id)
      return {
        ...user,
        workspaces: workspaces.map((ws: any) => ({
          ...ws,
          stats: deps.workspace.getStats(ws.id)
        }))
      }
    })
  })
}
