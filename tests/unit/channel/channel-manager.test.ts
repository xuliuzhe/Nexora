import { describe, it, expect, vi } from 'vitest'
import { ChannelManager } from '../../../src/main/channel/ChannelManager'
import type { ChannelPlugin, IncomingMessage, ChannelPluginStatus } from '../../../src/main/channel/types'

// Create a mock plugin
function createMockPlugin(): ChannelPlugin & { triggerMessage: (msg: IncomingMessage) => void } {
  let handler: ((msg: IncomingMessage) => void) | null = null
  let status: ChannelPluginStatus = 'stopped'
  return {
    name: 'test',
    initialize: vi.fn(async () => { status = 'initializing' }),
    start: vi.fn(async () => { status = 'running' }),
    stop: vi.fn(async () => { status = 'stopped' }),
    sendMessage: vi.fn(async () => {}),
    onMessage: (h) => { handler = h },
    getStatus: () => status,
    triggerMessage: (msg) => { handler?.(msg) }
  }
}

describe('ChannelManager', () => {
  const mockSessionManager = {
    getCoordinator: vi.fn()
  }

  const mockRetriever = { getRelevantContext: vi.fn().mockResolvedValue([]) }
  const mockSummarizer = { summarizeTaskResult: vi.fn().mockResolvedValue({ category: 'summary', content: 'test', keywords: '', importance: 5 }) }
  const mockLTM = { store: vi.fn() }

  it('should register and start plugins', async () => {
    const plugin = createMockPlugin()
    const cm = new ChannelManager(
      mockSessionManager as any,
      () => mockRetriever as any,
      () => mockSummarizer as any,
      () => mockLTM as any
    )
    cm.registerPlugin(plugin)
    await cm.startAll([{ name: 'test', enabled: true, config: {} }])
    expect(plugin.initialize).toHaveBeenCalled()
    expect(plugin.start).toHaveBeenCalled()
    expect(cm.getStatus()).toEqual({ test: 'running' })
    await cm.stopAll()
  })

  it('should reject unauthorized users', async () => {
    mockSessionManager.getCoordinator.mockResolvedValue(null)
    const plugin = createMockPlugin()
    const cm = new ChannelManager(
      mockSessionManager as any,
      () => mockRetriever as any,
      () => mockSummarizer as any,
      () => mockLTM as any
    )
    cm.registerPlugin(plugin)

    plugin.triggerMessage({
      channelName: 'test', channelUserId: 'unknown',
      text: 'hello', messageId: 'm1', isSlashCommand: false, metadata: {}
    })

    // Wait for async handling
    await new Promise(r => setTimeout(r, 50))
    expect(plugin.sendMessage).toHaveBeenCalledWith('unknown', expect.objectContaining({ content: expect.stringContaining('未授权') }))
  })

  it('should handle /help slash command', async () => {
    const mockCoordinator = { cancelAll: vi.fn(), handleMessage: vi.fn() }
    mockSessionManager.getCoordinator.mockResolvedValue({ userId: 'u1', coordinator: mockCoordinator })
    const plugin = createMockPlugin()
    const cm = new ChannelManager(
      mockSessionManager as any,
      () => mockRetriever as any,
      () => mockSummarizer as any,
      () => mockLTM as any
    )
    cm.registerPlugin(plugin)

    plugin.triggerMessage({
      channelName: 'test', channelUserId: 'user1',
      text: '/help', messageId: 'm2', isSlashCommand: true, metadata: {}
    })

    await new Promise(r => setTimeout(r, 50))
    expect(plugin.sendMessage).toHaveBeenCalledWith('user1', expect.objectContaining({ content: expect.stringContaining('/help') }))
  })

  it('should handle /cancel slash command', async () => {
    const mockCoordinator = { cancelAll: vi.fn(), handleMessage: vi.fn() }
    mockSessionManager.getCoordinator.mockResolvedValue({ userId: 'u1', coordinator: mockCoordinator })
    const plugin = createMockPlugin()
    const cm = new ChannelManager(
      mockSessionManager as any,
      () => mockRetriever as any,
      () => mockSummarizer as any,
      () => mockLTM as any
    )
    cm.registerPlugin(plugin)

    plugin.triggerMessage({
      channelName: 'test', channelUserId: 'user1',
      text: '/cancel', messageId: 'm3', isSlashCommand: true, metadata: {}
    })

    await new Promise(r => setTimeout(r, 50))
    expect(mockCoordinator.cancelAll).toHaveBeenCalled()
  })

  it('should skip disabled channels on startAll', async () => {
    const plugin = createMockPlugin()
    const cm = new ChannelManager(
      mockSessionManager as any,
      () => mockRetriever as any,
      () => mockSummarizer as any,
      () => mockLTM as any
    )
    cm.registerPlugin(plugin)
    await cm.startAll([{ name: 'test', enabled: false, config: {} }])
    expect(plugin.initialize).not.toHaveBeenCalled()
  })
})
