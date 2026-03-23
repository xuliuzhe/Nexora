import { useIpc } from './useIpc'
import { IPC } from '../../shared/ipcChannels'
import type { ChatRoom } from '../../main/chat/types'

export function useChatRooms(userId: string | undefined, workspaceId: string | undefined) {
  // Pass args as array so useIpc can spread them correctly
  const { data, error, loading, refresh } = useIpc<ChatRoom[]>(
    userId && workspaceId ? IPC.CHAT_ROOM_LIST : (null as any),
    userId && workspaceId ? [userId, workspaceId] : undefined
  )

  const createRoom = async (title?: string) => {
    if (!userId || !workspaceId) return null
    const room = await window.electronAPI.invoke(IPC.CHAT_ROOM_CREATE, [userId, workspaceId, title])
    refresh()
    return room as ChatRoom
  }

  const deleteRoom = async (roomId: string) => {
    await window.electronAPI.invoke(IPC.CHAT_ROOM_DELETE, roomId)
    refresh()
  }

  return { rooms: data ?? [], error, loading, refresh, createRoom, deleteRoom }
}
