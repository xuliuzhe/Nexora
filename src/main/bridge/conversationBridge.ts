import { ipcMain } from 'electron'
import { IPC } from '../../shared/ipcChannels'
import type { BridgeDeps } from './types'

export function registerConversationBridge(deps: BridgeDeps) {
  ipcMain.handle(IPC.CONV_LIST, async (_e, arg?: string | [string?, string?]) => {
    // Supports: (userId), ([userId, workspaceId])
    let userId: string | undefined
    let workspaceId: string | undefined
    if (Array.isArray(arg)) {
      userId = arg[0] ?? undefined
      workspaceId = arg[1] ?? undefined
    } else {
      userId = arg
    }
    if (workspaceId) return deps.conversation.getByWorkspace(workspaceId)
    if (userId) return deps.conversation.getByUserId(userId)
    return []
  })

  ipcMain.handle(IPC.CONV_MESSAGES, async (_e, conversationId: string) => {
    return deps.message.getByConversation(conversationId)
  })
}
