import type Database from 'better-sqlite3'
import type { ChannelManager } from './channel/ChannelManager'
import type { SessionManager } from './channel/SessionManager'
import type { WorkerPool } from './worker/WorkerPool'
import { createChildLogger } from './logger'

const log = createChildLogger('shutdown')

export function registerGracefulShutdown(deps: {
  db: Database.Database
  channelManager: ChannelManager
  sessionManager: SessionManager
  workerPool?: WorkerPool
}) {
  let shuttingDown = false

  const shutdown = async (signal: string) => {
    if (shuttingDown) return
    shuttingDown = true
    log.info({ signal }, 'Graceful shutdown initiated')

    try {
      // 1. Stop receiving new messages
      await deps.channelManager.stopAll()
      log.info('Channels stopped')
    } catch (err) {
      log.error({ err }, 'Error stopping channels')
    }

    try {
      // 2. Dispose active sessions
      deps.sessionManager.disposeAll()
      log.info('Sessions disposed')
    } catch (err) {
      log.error({ err }, 'Error disposing sessions')
    }

    try {
      // 3. Shutdown worker pool
      if (deps.workerPool) {
        await deps.workerPool.dispose()
        log.info('WorkerPool disposed')
      }
    } catch (err) {
      log.error({ err }, 'Error disposing worker pool')
    }

    try {
      // 4. Close database
      deps.db.close()
      log.info('Database closed')
    } catch (err) {
      log.error({ err }, 'Error closing database')
    }

    log.info('Shutdown complete')
    process.exit(0)
  }

  process.on('SIGTERM', () => shutdown('SIGTERM'))
  process.on('SIGINT', () => shutdown('SIGINT'))

  return shutdown
}
