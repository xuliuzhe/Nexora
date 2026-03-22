import { useEffect, useRef } from 'react'

/** Listen to main process event push */
export function useIpcEvent<T>(channel: string, handler: (data: T) => void) {
  const handlerRef = useRef(handler)
  handlerRef.current = handler

  useEffect(() => {
    const cleanup = window.electronAPI.on(channel, (data: unknown) => {
      handlerRef.current(data as T)
    })
    return cleanup
  }, [channel])
}
