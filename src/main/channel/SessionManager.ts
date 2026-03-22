import type { CoordinatorAgent } from '../agent/CoordinatorAgent'
import type { createUserChannelRepo } from '../database/repositories/userChannelRepo'
import type { createWorkspaceRepo } from '../database/repositories/workspaceRepo'
import { createChildLogger } from '../logger'

const log = createChildLogger('session')

type UserChannelRepo = ReturnType<typeof createUserChannelRepo>
type WorkspaceRepo = ReturnType<typeof createWorkspaceRepo>

interface Session {
  userId: string
  workspaceId: string
  coordinator: CoordinatorAgent
  lastActivity: number
}

export class SessionManager {
  private sessions = new Map<string, Session>()
  private staleTimeoutMs: number
  private cleanupTimer: ReturnType<typeof setInterval>

  constructor(
    private userChannelRepo: UserChannelRepo,
    private workspaceRepo: WorkspaceRepo,
    private coordinatorFactory: (userId: string) => CoordinatorAgent,
    staleTimeoutMs = 24 * 60 * 60 * 1000
  ) {
    this.staleTimeoutMs = staleTimeoutMs
    this.cleanupTimer = setInterval(() => this.cleanupStale(), 60 * 60 * 1000)
  }

  async getCoordinator(channelName: string, channelUserId: string, workspaceId?: string): Promise<{
    userId: string; workspaceId: string; coordinator: CoordinatorAgent
  } | null> {
    const binding = this.userChannelRepo.getByChannel(channelName, channelUserId)
    if (!binding) return null

    // Resolve workspace: explicit > channel default > user default
    const resolvedWsId = workspaceId
      ?? binding.default_workspace_id
      ?? this.workspaceRepo.getDefaultForUser(binding.user_id)?.id

    if (!resolvedWsId) return null

    const sessionKey = `${channelName}:${channelUserId}:${resolvedWsId}`

    const existing = this.sessions.get(sessionKey)
    if (existing) {
      existing.lastActivity = Date.now()
      return { userId: existing.userId, workspaceId: existing.workspaceId, coordinator: existing.coordinator }
    }

    const coordinator = this.coordinatorFactory(binding.user_id)
    this.sessions.set(sessionKey, {
      userId: binding.user_id,
      workspaceId: resolvedWsId,
      coordinator,
      lastActivity: Date.now()
    })
    log.info({ sessionKey, userId: binding.user_id, workspaceId: resolvedWsId }, 'New session created')
    return { userId: binding.user_id, workspaceId: resolvedWsId, coordinator }
  }

  getActiveCount(): number {
    return this.sessions.size
  }

  clearSession(channelName: string, channelUserId: string, workspaceId?: string): void {
    if (workspaceId) {
      const key = `${channelName}:${channelUserId}:${workspaceId}`
      const session = this.sessions.get(key)
      if (session) {
        session.coordinator.dispose()
        this.sessions.delete(key)
      }
    } else {
      // Clear all sessions for this channel user
      const prefix = `${channelName}:${channelUserId}:`
      for (const [key, session] of this.sessions) {
        if (key.startsWith(prefix)) {
          session.coordinator.dispose()
          this.sessions.delete(key)
        }
      }
    }
  }

  disposeAll(): void {
    for (const [key, session] of this.sessions) {
      session.coordinator.dispose()
    }
    this.sessions.clear()
    clearInterval(this.cleanupTimer)
    log.info('All sessions disposed')
  }

  private cleanupStale(): void {
    const now = Date.now()
    for (const [key, session] of this.sessions) {
      if (now - session.lastActivity > this.staleTimeoutMs) {
        session.coordinator.dispose()
        this.sessions.delete(key)
        log.info({ sessionKey: key }, 'Stale session cleaned up')
      }
    }
  }
}
