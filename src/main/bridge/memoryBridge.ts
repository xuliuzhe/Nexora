import { ipcMain } from 'electron'
import { IPC } from '../../shared/ipcChannels'
import type { BridgeDeps } from './types'

export function registerMemoryBridge(deps: BridgeDeps) {
  ipcMain.handle(IPC.MEMORY_LIST_BY_USER, async (_e, userId: string, category?: string) => {
    return deps.memory.getByUserId(userId, category)
  })

  ipcMain.handle(IPC.MEMORY_SEARCH, async (_e, userId: string, query: string) => {
    return deps.memory.search(userId, query, 20)
  })

  ipcMain.handle(IPC.MEMORY_DELETE, async (_e, id: string) => {
    deps.memory.delete(id)
    return { success: true }
  })
}
