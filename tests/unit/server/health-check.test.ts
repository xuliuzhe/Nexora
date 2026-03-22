import { describe, it, expect, vi } from 'vitest'

// Mock express
const mockJson = vi.fn()
const mockGet = vi.fn()
const mockListen = vi.fn((_port: number, cb?: () => void) => {
  cb?.()
  return { close: vi.fn() }
})

vi.mock('express', () => ({
  default: () => ({
    get: mockGet,
    listen: mockListen
  })
}))

import { createHealthCheckServer } from '../../../src/main/server/healthCheck'

describe('Health Check Server', () => {
  it('should start on configured port', () => {
    const mockDeps = {
      channelManager: { getStatus: vi.fn(() => ({ feishu: 'running' })) } as any,
      sessionManager: { getActiveCount: vi.fn(() => 3) } as any,
    }

    createHealthCheckServer({ ...mockDeps, port: 19821 })
    expect(mockListen).toHaveBeenCalledWith(19821, expect.any(Function))
  })

  it('should register /health endpoint', () => {
    const mockDeps = {
      channelManager: { getStatus: vi.fn(() => ({})) } as any,
      sessionManager: { getActiveCount: vi.fn(() => 0) } as any,
    }

    createHealthCheckServer(mockDeps)
    expect(mockGet).toHaveBeenCalledWith('/health', expect.any(Function))
  })

  it('should return health data', () => {
    const mockDeps = {
      channelManager: { getStatus: vi.fn(() => ({ feishu: 'running' })) } as any,
      sessionManager: { getActiveCount: vi.fn(() => 2) } as any,
    }

    createHealthCheckServer(mockDeps)

    // Get the handler that was registered
    const handler = mockGet.mock.calls[mockGet.mock.calls.length - 1][1]
    const res = { json: mockJson }
    handler({}, res)

    expect(mockJson).toHaveBeenCalledWith(expect.objectContaining({
      status: 'ok',
      activeSessions: 2,
      channels: { feishu: 'running' }
    }))
  })
})
