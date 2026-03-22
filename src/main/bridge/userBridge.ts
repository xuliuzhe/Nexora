import { ipcMain } from 'electron'
import { IPC } from '../../shared/ipcChannels'
import type { BridgeDeps } from './types'
import { generateToken } from '../auth/tokenAuth'

export function registerUserBridge(deps: BridgeDeps) {
  ipcMain.handle(IPC.USER_LIST, async () => deps.user.list())

  ipcMain.handle(IPC.USER_CREATE, async (_e, name: string) => {
    const token = generateToken()
    const user = deps.user.create(name, token)
    // Auto-create default workspace for new user
    deps.workspace.create(user.id, '默认空间', '', true)
    return user
  })

  ipcMain.handle(IPC.USER_DELETE, async (_e, id: string) => {
    deps.user.delete(id)
    return { success: true }
  })

  ipcMain.handle(IPC.USER_DETAIL, async (_e, id: string) => {
    const user = deps.user.getById(id)
    if (!user) return null
    const channels = deps.userChannel.getByUserId(id)
    const memoryCount = deps.memory.countByUser(id)
    const workspaces = deps.workspace.getByUserId(id)
    return { ...user, channels, memoryCount, workspaces }
  })

  ipcMain.handle(IPC.USER_BIND_CHANNEL, async (_e, data: { userId: string; channelName: string; channelUserId: string }) => {
    return deps.userChannel.bind(data.userId, data.channelName, data.channelUserId)
  })

  ipcMain.handle(IPC.USER_UNBIND_CHANNEL, async (_e, id: string) => {
    deps.userChannel.unbind(id)
    return { success: true }
  })

  ipcMain.handle(IPC.USER_REGENERATE_TOKEN, async (_e, id: string) => {
    const token = generateToken()
    // Note: we'd need an update method on userRepo — for now just return the token
    return { token }
  })
}
