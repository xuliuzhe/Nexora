/**
 * @deprecated 由 TraceLogger 取代。保留用于向后兼容，将在下个大版本移除。
 */
export type LogLevel = 'info' | 'warn' | 'error' | 'debug'

export interface AgentLogEntry {
  timestamp: number
  agentName: string
  role: 'router' | 'executor'
  level: LogLevel
  message: string
  data?: unknown
}

export class AgentLogger {
  private static logs = new Map<string, AgentLogEntry[]>()
  private static maxLogsPerAgent = 200
  private static listeners: Array<(entry: AgentLogEntry) => void> = []

  static log(
    agentName: string,
    role: string,
    level: LogLevel,
    message: string,
    data?: unknown
  ): void {
    const entry: AgentLogEntry = {
      timestamp: Date.now(),
      agentName,
      role: role as AgentLogEntry['role'],
      level,
      message,
      data
    }

    // Store in memory buffer (ring buffer per agent, max 200)
    if (!this.logs.has(agentName)) this.logs.set(agentName, [])
    const agentLogs = this.logs.get(agentName)!
    agentLogs.push(entry)
    if (agentLogs.length > this.maxLogsPerAgent) agentLogs.shift()

    // Notify listeners (for IPC relay)
    for (const listener of this.listeners) {
      try {
        listener(entry)
      } catch {
        // Ignore listener errors
      }
    }
  }

  static getLogs(agentName: string): AgentLogEntry[] {
    return this.logs.get(agentName) ?? []
  }

  static getAllLogs(): AgentLogEntry[] {
    const all: AgentLogEntry[] = []
    for (const entries of this.logs.values()) {
      all.push(...entries)
    }
    return all.sort((a, b) => a.timestamp - b.timestamp)
  }

  static getAgentNames(): string[] {
    return Array.from(this.logs.keys())
  }

  static clear(agentName?: string): void {
    if (agentName) {
      this.logs.delete(agentName)
    } else {
      this.logs.clear()
    }
  }

  /** Subscribe to new log entries. Returns an unsubscribe function. */
  static onLog(listener: (entry: AgentLogEntry) => void): () => void {
    this.listeners.push(listener)
    return () => {
      const idx = this.listeners.indexOf(listener)
      if (idx >= 0) this.listeners.splice(idx, 1)
    }
  }
}
