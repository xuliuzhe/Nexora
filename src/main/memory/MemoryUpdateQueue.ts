import type { MemoryExtractor, ExtractedFact } from './MemoryExtractor'
import { createChildLogger } from '../logger'

const log = createChildLogger('memory-update-queue')

export class MemoryUpdateQueue {
  private pendingMessages: Array<{ role: string; content: string }> = []
  private debounceTimer: NodeJS.Timeout | null = null
  private processing = false
  private flushPromise: Promise<void> | null = null

  constructor(
    private extractor: MemoryExtractor,
    private onFactsExtracted: (facts: ExtractedFact[]) => void | Promise<void>,
    private debounceMs: number = 30_000
  ) {}

  /**
   * Add messages to the queue and reset the debounce timer.
   * Each call resets the timer so extraction is deferred until
   * no new messages arrive for debounceMs milliseconds.
   */
  enqueue(messages: Array<{ role: string; content: string }>): void {
    this.pendingMessages.push(...messages)

    if (this.debounceTimer !== null) {
      clearTimeout(this.debounceTimer)
      this.debounceTimer = null
    }

    this.debounceTimer = setTimeout(() => {
      this.debounceTimer = null
      this.flush().catch(err => {
        log.warn({ err }, 'flush() failed in debounce timer')
      })
    }, this.debounceMs)
  }

  /**
   * Force immediate processing of all pending messages.
   * If already processing, waits for the current flush to complete
   * then processes any remaining messages.
   * If no messages are pending, returns immediately.
   */
  async flush(): Promise<void> {
    // If already flushing, wait for it then check if there is more to process
    if (this.flushPromise !== null) {
      await this.flushPromise
      // After previous flush completes, flush any newly accumulated messages
      if (this.pendingMessages.length > 0) {
        return this.flush()
      }
      return
    }

    if (this.pendingMessages.length === 0) {
      return
    }

    // Drain the pending queue atomically before the async work begins
    const messages = this.pendingMessages.splice(0)

    this.processing = true
    this.flushPromise = this._doFlush(messages)

    try {
      await this.flushPromise
    } finally {
      this.processing = false
      this.flushPromise = null
    }
  }

  private async _doFlush(messages: Array<{ role: string; content: string }>): Promise<void> {
    try {
      log.debug({ count: messages.length }, 'Extracting facts from pending messages')
      const result = await this.extractor.extract(messages)
      if (result.filteredFacts.length > 0) {
        await this.onFactsExtracted(result.filteredFacts)
      }
      log.debug(
        { total: result.facts.length, filtered: result.filteredFacts.length },
        'Fact extraction complete'
      )
    } catch (err) {
      log.warn({ err }, 'Error during fact extraction in flush')
    }
  }

  /**
   * Cancel the pending debounce timer and clear the message queue.
   * No further processing will occur after dispose() is called.
   */
  dispose(): void {
    if (this.debounceTimer !== null) {
      clearTimeout(this.debounceTimer)
      this.debounceTimer = null
    }
    this.pendingMessages = []
  }

  /** Returns true if there are messages waiting to be processed. */
  get hasPending(): boolean {
    return this.pendingMessages.length > 0
  }

  /** Returns the number of messages currently waiting to be processed. */
  get pendingCount(): number {
    return this.pendingMessages.length
  }
}
