import { createChildLogger } from '../logger'

const log = createChildLogger('concurrency')

export class ConcurrencyLimiter {
  private running = 0
  private queue: Array<{ fn: () => Promise<any>; resolve: (v: any) => void; reject: (e: any) => void }> = []

  constructor(private maxConcurrency: number = 5) {}

  async run<T>(fn: () => Promise<T>): Promise<T> {
    if (this.running < this.maxConcurrency) {
      return this.execute(fn)
    }
    return new Promise((resolve, reject) => {
      this.queue.push({ fn, resolve, reject })
      log.debug({ queueSize: this.queue.length, running: this.running }, 'Task queued')
    })
  }

  private async execute<T>(fn: () => Promise<T>): Promise<T> {
    this.running++
    try {
      return await fn()
    } finally {
      this.running--
      this.processQueue()
    }
  }

  private processQueue(): void {
    if (this.queue.length === 0 || this.running >= this.maxConcurrency) return
    const next = this.queue.shift()!
    this.execute(next.fn).then(next.resolve, next.reject)
  }

  getStatus(): { running: number; queued: number } {
    return { running: this.running, queued: this.queue.length }
  }
}
