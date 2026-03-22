import { describe, it, expect, vi } from 'vitest'
import { registerGracefulShutdown } from '../../src/main/shutdown'

describe('Graceful Shutdown', () => {
  it('should register signal handlers', () => {
    const onSpy = vi.spyOn(process, 'on')

    registerGracefulShutdown({
      db: { close: vi.fn() } as any,
      channelManager: { stopAll: vi.fn() } as any,
      sessionManager: { disposeAll: vi.fn() } as any,
    })

    expect(onSpy).toHaveBeenCalledWith('SIGTERM', expect.any(Function))
    expect(onSpy).toHaveBeenCalledWith('SIGINT', expect.any(Function))

    onSpy.mockRestore()
  })

  it('should call shutdown steps in order', async () => {
    const order: string[] = []
    const deps = {
      db: { close: vi.fn(() => order.push('db')) } as any,
      channelManager: { stopAll: vi.fn(async () => order.push('channels')) } as any,
      sessionManager: { disposeAll: vi.fn(() => order.push('sessions')) } as any,
      workerPool: { dispose: vi.fn(async () => order.push('workers')) } as any,
    }

    const exitSpy = vi.spyOn(process, 'exit').mockImplementation((() => {}) as any)

    const shutdown = registerGracefulShutdown(deps)
    await shutdown('SIGTERM')

    expect(order).toEqual(['channels', 'sessions', 'workers', 'db'])
    expect(exitSpy).toHaveBeenCalledWith(0)

    exitSpy.mockRestore()
  })
})
