import express from 'express'
import type { ChannelManager } from '../channel/ChannelManager'
import type { SessionManager } from '../channel/SessionManager'
import { createChildLogger } from '../logger'

const log = createChildLogger('health')

export function createHealthCheckServer(deps: {
  channelManager: ChannelManager
  sessionManager: SessionManager
  port?: number
}) {
  const app = express()
  const port = deps.port ?? 19820

  app.get('/health', (_req, res) => {
    res.json({
      status: 'ok',
      uptime: process.uptime(),
      memory: process.memoryUsage(),
      activeSessions: deps.sessionManager.getActiveCount(),
      channels: deps.channelManager.getStatus(),
      timestamp: new Date().toISOString()
    })
  })

  const server = app.listen(port, () => {
    log.info({ port }, 'Health check server started')
  })

  return server
}
