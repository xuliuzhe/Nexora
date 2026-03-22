export class MessageDedup {
  private seen = new Map<string, number>()
  private ttlMs: number
  private cleanupTimer: ReturnType<typeof setInterval>

  constructor(ttlMs = 5 * 60 * 1000) {
    this.ttlMs = ttlMs
    this.cleanupTimer = setInterval(() => this.cleanup(), 60_000)
  }

  isDuplicate(eventId: string): boolean {
    if (this.seen.has(eventId)) return true
    this.seen.set(eventId, Date.now())
    return false
  }

  dispose(): void {
    clearInterval(this.cleanupTimer)
    this.seen.clear()
  }

  private cleanup(): void {
    const now = Date.now()
    for (const [id, ts] of this.seen) {
      if (now - ts > this.ttlMs) this.seen.delete(id)
    }
  }
}
