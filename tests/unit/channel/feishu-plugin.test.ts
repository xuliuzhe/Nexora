import { describe, it, expect } from 'vitest'
import { FeishuPlugin } from '../../../src/main/channel/plugins/feishu/FeishuPlugin'

describe('FeishuPlugin', () => {
  it('should have correct name and initial status', () => {
    const plugin = new FeishuPlugin()
    expect(plugin.name).toBe('feishu')
    expect(plugin.getStatus()).toBe('stopped')
  })

  it('should throw if started without initialization', async () => {
    const plugin = new FeishuPlugin()
    await expect(plugin.start()).rejects.toThrow('not initialized')
  })

  it('should register message handler', () => {
    const plugin = new FeishuPlugin()
    const handler = () => {}
    plugin.onMessage(handler)
    // No throw
  })

  it('should handle sendMessage when client is null', async () => {
    const plugin = new FeishuPlugin()
    // Should not throw when client is null
    await plugin.sendMessage('user1', { type: 'text', content: 'test' })
  })

  it('should handle updateMessage when client is null', async () => {
    const plugin = new FeishuPlugin()
    await plugin.updateMessage('msg1', { type: 'text', content: 'updated' })
  })

  it('should stop cleanly', async () => {
    const plugin = new FeishuPlugin()
    await plugin.stop()
    expect(plugin.getStatus()).toBe('stopped')
  })
})
