import { describe, it, expect } from 'vitest'
import { ConcurrencyLimiter } from '../../../src/main/agent/ConcurrencyLimiter'

describe('ConcurrencyLimiter', () => {
  it('should limit concurrent execution', async () => {
    const limiter = new ConcurrencyLimiter(2)
    let maxConcurrent = 0
    let current = 0

    const task = () => limiter.run(async () => {
      current++
      maxConcurrent = Math.max(maxConcurrent, current)
      await new Promise(r => setTimeout(r, 50))
      current--
    })

    await Promise.all([task(), task(), task(), task()])
    expect(maxConcurrent).toBeLessThanOrEqual(2)
  })

  it('should execute tasks when below limit', async () => {
    const limiter = new ConcurrencyLimiter(5)
    const result = await limiter.run(async () => 42)
    expect(result).toBe(42)
  })

  it('should report correct status', async () => {
    const limiter = new ConcurrencyLimiter(1)
    const status = limiter.getStatus()
    expect(status.running).toBe(0)
    expect(status.queued).toBe(0)
  })

  it('should propagate errors from tasks', async () => {
    const limiter = new ConcurrencyLimiter(2)
    await expect(limiter.run(async () => { throw new Error('fail') })).rejects.toThrow('fail')
  })

  it('should process queue after task completes', async () => {
    const limiter = new ConcurrencyLimiter(1)
    const order: number[] = []

    const p1 = limiter.run(async () => { order.push(1); return 1 })
    const p2 = limiter.run(async () => { order.push(2); return 2 })
    const p3 = limiter.run(async () => { order.push(3); return 3 })

    const results = await Promise.all([p1, p2, p3])
    expect(results).toEqual([1, 2, 3])
    expect(order).toEqual([1, 2, 3])
  })
})
