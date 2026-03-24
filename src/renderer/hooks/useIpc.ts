import useSWR, { type SWRConfiguration } from 'swr'
import { useCallback } from 'react'

import type { AgentActivityEvent } from '../../shared/ipcChannels'
import type { AgentLogEntry } from '../../main/agent/AgentLogger'

declare global {
  interface Window {
    electronAPI: {
      invoke: (channel: string, ...args: unknown[]) => Promise<unknown>
      on: (channel: string, callback: (...args: unknown[]) => void) => () => void
      onAgentActivity: (callback: (event: AgentActivityEvent) => void) => void
      offAgentActivity: () => void
      onAgentLog: (callback: (entry: AgentLogEntry) => void) => () => void
      offAgentLog: () => void
    }
  }
}

/** SWR-wrapped IPC call — auto-caching, dedup, retry */
export function useIpc<T>(channel: string, args?: unknown, options?: SWRConfiguration) {
  const key = args !== undefined ? `${channel}:${JSON.stringify(args)}` : channel

  const fetcher = useCallback(async () => {
    // Handle array args correctly by spreading them
    if (Array.isArray(args)) {
      return window.electronAPI.invoke(channel, ...args) as Promise<T>
    }
    return window.electronAPI.invoke(channel, args) as Promise<T>
  }, [channel, args])

  const { data, error, isLoading, mutate } = useSWR<T>(key, fetcher, {
    revalidateOnFocus: false,
    dedupingInterval: 2000,
    ...options
  })

  return { data: data ?? null, error, loading: isLoading, refresh: mutate }
}
