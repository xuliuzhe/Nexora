import { useState, useCallback } from 'react'
import { useIpcEvent } from './useIpcEvent'
import { IPC } from '../../shared/ipcChannels'

export interface AppNotification {
  id: string
  type: 'info' | 'success' | 'warning' | 'error'
  title: string
  message: string
  timestamp: number
}

export function useNotification() {
  const [notifications, setNotifications] = useState<AppNotification[]>([])
  const [unreadCount, setUnreadCount] = useState(0)

  useIpcEvent<AppNotification>(IPC.EVENT_NOTIFICATION, (data) => {
    setNotifications(prev => [data, ...prev].slice(0, 50))
    setUnreadCount(prev => prev + 1)
  })

  const markRead = useCallback(() => setUnreadCount(0), [])
  const clear = useCallback(() => {
    setNotifications([])
    setUnreadCount(0)
  }, [])

  return { notifications, unreadCount, markRead, clear }
}
