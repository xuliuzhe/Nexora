import { describe, it, expect, vi, beforeEach } from 'vitest'
import { SessionManager } from '../../../src/main/channel/SessionManager'

describe('SessionManager', () => {
  const mockUserChannelRepo = {
    getByChannel: vi.fn()
  }

  const mockWorkspaceRepo = {
    getDefaultForUser: vi.fn()
  }

  const mockCoordinator = {
    handleMessage: vi.fn(),
    cancelAll: vi.fn(),
    dispose: vi.fn(),
    bus: { dispose: vi.fn() }
  }

  const coordinatorFactory = vi.fn().mockReturnValue(mockCoordinator)

  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('should return null for unbound channel user', async () => {
    mockUserChannelRepo.getByChannel.mockReturnValue(undefined)
    const sm = new SessionManager(mockUserChannelRepo as any, mockWorkspaceRepo as any, coordinatorFactory)
    const result = await sm.getCoordinator('feishu', 'unknown-user')
    expect(result).toBeNull()
    sm.disposeAll()
  })

  it('should create session for bound user', async () => {
    mockUserChannelRepo.getByChannel.mockReturnValue({ user_id: 'u1', default_workspace_id: 'ws1' })
    const sm = new SessionManager(mockUserChannelRepo as any, mockWorkspaceRepo as any, coordinatorFactory)
    const result = await sm.getCoordinator('feishu', 'feishu-user-1')
    expect(result).not.toBeNull()
    expect(result!.userId).toBe('u1')
    expect(coordinatorFactory).toHaveBeenCalledWith('u1')
    sm.disposeAll()
  })

  it('should reuse existing session', async () => {
    mockUserChannelRepo.getByChannel.mockReturnValue({ user_id: 'u1', default_workspace_id: 'ws1' })
    const sm = new SessionManager(mockUserChannelRepo as any, mockWorkspaceRepo as any, coordinatorFactory)
    await sm.getCoordinator('feishu', 'feishu-user-1')
    await sm.getCoordinator('feishu', 'feishu-user-1')
    expect(coordinatorFactory).toHaveBeenCalledTimes(1)
    sm.disposeAll()
  })

  it('should track active session count', async () => {
    mockUserChannelRepo.getByChannel.mockReturnValue({ user_id: 'u1', default_workspace_id: 'ws1' })
    const sm = new SessionManager(mockUserChannelRepo as any, mockWorkspaceRepo as any, coordinatorFactory)
    expect(sm.getActiveCount()).toBe(0)
    await sm.getCoordinator('feishu', 'user-1')
    expect(sm.getActiveCount()).toBe(1)
    sm.disposeAll()
    expect(sm.getActiveCount()).toBe(0)
  })

  it('should clear individual session', async () => {
    mockUserChannelRepo.getByChannel.mockReturnValue({ user_id: 'u1', default_workspace_id: 'ws1' })
    const sm = new SessionManager(mockUserChannelRepo as any, mockWorkspaceRepo as any, coordinatorFactory)
    await sm.getCoordinator('feishu', 'user-1')
    sm.clearSession('feishu', 'user-1')
    expect(sm.getActiveCount()).toBe(0)
    expect(mockCoordinator.dispose).toHaveBeenCalled()
    sm.disposeAll()
  })
})
