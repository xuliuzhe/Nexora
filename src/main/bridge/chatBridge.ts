import { ipcMain } from 'electron'
import { IPC } from '../../shared/ipcChannels'
import type { BridgeDeps } from './types'
import { createChildLogger } from '../logger'

const log = createChildLogger('chat-bridge')

export function registerChatBridge(deps: BridgeDeps): void {
  const { chatService } = deps

  ipcMain.handle(IPC.CHAT_ROOM_LIST, (_e, args: [string, string]) => {
    const [userId, workspaceId] = args
    return chatService.getRooms(userId, workspaceId)
  })

  ipcMain.handle(IPC.CHAT_ROOM_CREATE, (_e, args: [string, string, string?]) => {
    const [userId, workspaceId, title] = args
    log.info({ userId, workspaceId, title }, 'Creating chat room')
    return chatService.createRoom(userId, workspaceId, title)
  })

  ipcMain.handle(IPC.CHAT_ROOM_DELETE, (_e, roomId: string) => {
    chatService.deleteRoom(roomId)
  })

  ipcMain.handle(IPC.CHAT_HISTORY, (_e, args: [string, number?, number?]) => {
    const [roomId, limit, before] = args
    return chatService.getHistory(roomId, limit, before)
  })

  ipcMain.handle(IPC.CHAT_SEND, (_e, args: [string, string, string, string]) => {
    const [roomId, text, userId, workspaceId] = args
    log.info({ roomId, textLen: text.length, userId }, 'Chat message received')
    // Fire and forget — response comes via events. Catch errors to prevent unhandled rejection.
    chatService.sendMessage(roomId, text, userId, workspaceId).catch(err => {
      log.error({ err, roomId }, 'Chat sendMessage unhandled error')
    })
  })

  ipcMain.handle(IPC.CHAT_CANCEL, (_e, roomId: string) => {
    chatService.cancelExecution(roomId)
  })

  ipcMain.handle(IPC.CHAT_ROOM_AGENT, (_e, args: [string, string, string, string]) => {
    const [userId, workspaceId, agentName, title] = args
    log.info({ userId, workspaceId, agentName }, 'Getting or creating agent chat room')
    return chatService.getOrCreateAgentRoom(userId, workspaceId, agentName, title)
  })
}
