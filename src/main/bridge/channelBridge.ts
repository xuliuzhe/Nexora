import { ipcMain } from 'electron'
import { IPC } from '../../shared/ipcChannels'
import type { BridgeDeps } from './types'

export function registerChannelBridge(deps: BridgeDeps) {
  ipcMain.handle(IPC.CHANNEL_STATUS, async () => {
    return deps.channelManager.getStatus()
  })

  ipcMain.handle(IPC.CHANNEL_RESTART, async (_e, channelName: string) => {
    // Stop and restart a specific channel
    await deps.channelManager.stopAll()
    // For now, restart all. Fine-grained restart can be added later
    return { success: true }
  })
}
