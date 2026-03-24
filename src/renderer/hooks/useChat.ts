import { useState, useCallback, useRef, useEffect } from 'react'
import { useIpc } from './useIpc'
import { useIpcEvent } from './useIpcEvent'
import { IPC } from '../../shared/ipcChannels'
import type { ChatMessage, ChatEvent, StatusContent } from '../../main/chat/types'

export function useChat(roomId: string | undefined) {
  // Pass args as array so useIpc can spread them correctly
  const { data: history, loading, refresh } = useIpc<ChatMessage[]>(
    roomId ? IPC.CHAT_HISTORY : (null as any),
    roomId ? [roomId, 100] : undefined,
    { revalidateOnMount: true, keepPreviousData: true }
  )
  const [liveMessages, setLiveMessages] = useState<ChatMessage[]>([])
  const [status, setStatus] = useState<StatusContent | null>(null)
  const prevRoomId = useRef(roomId)

  // Reset live messages when room changes, and force refresh history from DB
  useEffect(() => {
    if (prevRoomId.current !== roomId) {
      setLiveMessages([])
      setStatus(null)
      prevRoomId.current = roomId
      // Force SWR to refetch history from database
      if (roomId) refresh()
    }
  }, [roomId, refresh])

  // Listen for chat events
  useIpcEvent<ChatEvent>(IPC.CHAT_EVENT, useCallback((event: ChatEvent) => {
    if (event.roomId !== roomId) return
    if (event.type === 'message') {
      setLiveMessages(prev => [...prev, event.data as ChatMessage])
    } else if (event.type === 'status') {
      const s = event.data as StatusContent
      setStatus(s)
      if (s.status === 'completed' || s.status === 'failed') {
        setTimeout(() => setStatus(null), 2000)
      }
    }
  }, [roomId]))

  // Merge history + live, deduplicate by id
  const messages = (() => {
    const all = [...(history ?? []), ...liveMessages]
    const seen = new Set<string>()
    return all.filter(m => {
      if (seen.has(m.id)) return false
      seen.add(m.id)
      return true
    })
  })()

  const isProcessing = status?.status === 'thinking' || status?.status === 'executing'

  const sendMessage = useCallback(async (text: string, userId: string, workspaceId: string) => {
    if (!roomId) return
    await window.electronAPI.invoke(IPC.CHAT_SEND, [roomId, text, userId, workspaceId])
  }, [roomId])

  const cancelExecution = useCallback(async () => {
    if (!roomId) return
    await window.electronAPI.invoke(IPC.CHAT_CANCEL, roomId)
  }, [roomId])

  return { messages, loading, isProcessing, status, sendMessage, cancelExecution }
}
