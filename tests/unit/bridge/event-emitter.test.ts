import { describe, it, expect, vi } from 'vitest'

// Mock electron
vi.mock('electron', () => ({
  BrowserWindow: {
    getAllWindows: vi.fn(() => [])
  }
}))

import { emitToRenderer } from '../../../src/main/bridge/eventEmitter'

describe('emitToRenderer', () => {
  it('should not throw when no windows exist', () => {
    expect(() => emitToRenderer('test:channel', { data: 'test' })).not.toThrow()
  })

  it('should send to all non-destroyed windows', async () => {
    const { BrowserWindow } = await import('electron')
    const mockSend = vi.fn()
    ;(BrowserWindow.getAllWindows as any).mockReturnValue([
      { isDestroyed: () => false, webContents: { send: mockSend } },
      { isDestroyed: () => true, webContents: { send: vi.fn() } }
    ])

    emitToRenderer('test:channel', { hello: 'world' })
    expect(mockSend).toHaveBeenCalledWith('test:channel', { hello: 'world' })
    expect(mockSend).toHaveBeenCalledTimes(1)
  })
})
