import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { MemoryUpdateQueue } from '../../../src/main/memory/MemoryUpdateQueue'
import type { MemoryExtractor, ExtractedFact, ExtractionResult } from '../../../src/main/memory/MemoryExtractor'

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

const makeFact = (content: string, confidence = 0.9): ExtractedFact => ({
  content,
  category: 'knowledge',
  confidence
})

const makeResult = (filteredFacts: ExtractedFact[]): ExtractionResult => ({
  facts: filteredFacts,
  filteredFacts
})

const makeMessages = (count: number) =>
  Array.from({ length: count }, (_, i) => ({ role: 'user', content: `msg ${i}` }))

function makeExtractor(filteredFacts: ExtractedFact[] = []): MemoryExtractor {
  return {
    extract: vi.fn().mockResolvedValue(makeResult(filteredFacts)),
    mergeFacts: vi.fn()
  } as unknown as MemoryExtractor
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe('MemoryUpdateQueue', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })

  afterEach(() => {
    vi.useRealTimers()
    vi.clearAllMocks()
  })

  // -------------------------------------------------------------------------
  // Constructor / initial state
  // -------------------------------------------------------------------------
  describe('initial state', () => {
    it('should start with no pending messages', () => {
      const q = new MemoryUpdateQueue(makeExtractor(), vi.fn())
      expect(q.hasPending).toBe(false)
      expect(q.pendingCount).toBe(0)
      q.dispose()
    })
  })

  // -------------------------------------------------------------------------
  // enqueue()
  // -------------------------------------------------------------------------
  describe('enqueue()', () => {
    it('should accumulate messages and reflect in pendingCount / hasPending', () => {
      const q = new MemoryUpdateQueue(makeExtractor(), vi.fn(), 1000)
      q.enqueue([{ role: 'user', content: 'hello' }])
      expect(q.hasPending).toBe(true)
      expect(q.pendingCount).toBe(1)

      q.enqueue([{ role: 'assistant', content: 'hi' }, { role: 'user', content: 'bye' }])
      expect(q.pendingCount).toBe(3)
      q.dispose()
    })

    it('should not call extractor before the debounce timer fires', () => {
      const extractor = makeExtractor()
      const q = new MemoryUpdateQueue(extractor, vi.fn(), 1000)
      q.enqueue(makeMessages(3))

      vi.advanceTimersByTime(500)
      expect(extractor.extract).not.toHaveBeenCalled()
      q.dispose()
    })

    it('should call extractor after debounceMs elapses', async () => {
      const extractor = makeExtractor([makeFact('f1')])
      const cb = vi.fn()
      const q = new MemoryUpdateQueue(extractor, cb, 1000)
      q.enqueue(makeMessages(2))

      await vi.runAllTimersAsync()

      expect(extractor.extract).toHaveBeenCalledOnce()
      expect(extractor.extract).toHaveBeenCalledWith(makeMessages(2))
    })

    it('should reset the debounce timer on each enqueue', async () => {
      const extractor = makeExtractor([makeFact('f1')])
      const q = new MemoryUpdateQueue(extractor, vi.fn(), 1000)

      q.enqueue([{ role: 'user', content: 'first' }])
      vi.advanceTimersByTime(800)

      // Second enqueue before timer fires — should reset it
      q.enqueue([{ role: 'user', content: 'second' }])
      vi.advanceTimersByTime(800) // still only 800 ms since last enqueue

      expect(extractor.extract).not.toHaveBeenCalled()

      // Now let the full 1000 ms pass since last enqueue
      await vi.runAllTimersAsync()
      expect(extractor.extract).toHaveBeenCalledOnce()
      // All messages should be batched together
      expect(extractor.extract).toHaveBeenCalledWith([
        { role: 'user', content: 'first' },
        { role: 'user', content: 'second' }
      ])
      q.dispose()
    })

    it('should pass all accumulated messages to extractor in one batch', async () => {
      const extractor = makeExtractor()
      const q = new MemoryUpdateQueue(extractor, vi.fn(), 500)
      const batch1 = makeMessages(2)
      const batch2 = makeMessages(3)

      q.enqueue(batch1)
      q.enqueue(batch2)

      await vi.runAllTimersAsync()

      expect(extractor.extract).toHaveBeenCalledOnce()
      expect(extractor.extract).toHaveBeenCalledWith([...batch1, ...batch2])
      q.dispose()
    })
  })

  // -------------------------------------------------------------------------
  // flush()
  // -------------------------------------------------------------------------
  describe('flush()', () => {
    it('should process messages immediately without waiting for debounce', async () => {
      const extractor = makeExtractor([makeFact('f1')])
      const cb = vi.fn()
      const q = new MemoryUpdateQueue(extractor, cb, 30_000)

      q.enqueue(makeMessages(2))
      expect(extractor.extract).not.toHaveBeenCalled()

      await q.flush()

      expect(extractor.extract).toHaveBeenCalledOnce()
      expect(cb).toHaveBeenCalledOnce()
      expect(cb).toHaveBeenCalledWith([makeFact('f1')])
      q.dispose()
    })

    it('should return immediately when there are no pending messages', async () => {
      const extractor = makeExtractor()
      const q = new MemoryUpdateQueue(extractor, vi.fn(), 1000)

      await q.flush()

      expect(extractor.extract).not.toHaveBeenCalled()
      q.dispose()
    })

    it('should clear pending messages after flush', async () => {
      const extractor = makeExtractor()
      const q = new MemoryUpdateQueue(extractor, vi.fn(), 1000)
      q.enqueue(makeMessages(3))

      await q.flush()

      expect(q.hasPending).toBe(false)
      expect(q.pendingCount).toBe(0)
      q.dispose()
    })

    it('should only pass filteredFacts to callback', async () => {
      const lowConfidence = makeFact('low', 0.3)
      const highConfidence = makeFact('high', 0.9)
      const extractor = {
        extract: vi.fn().mockResolvedValue({
          facts: [lowConfidence, highConfidence],
          filteredFacts: [highConfidence]
        }),
        mergeFacts: vi.fn()
      } as unknown as MemoryExtractor
      const cb = vi.fn()
      const q = new MemoryUpdateQueue(extractor, cb, 1000)

      q.enqueue(makeMessages(1))
      await q.flush()

      expect(cb).toHaveBeenCalledWith([highConfidence])
      q.dispose()
    })

    it('should not call callback when filteredFacts is empty', async () => {
      const extractor = makeExtractor([]) // no filtered facts
      const cb = vi.fn()
      const q = new MemoryUpdateQueue(extractor, cb, 1000)

      q.enqueue(makeMessages(1))
      await q.flush()

      expect(extractor.extract).toHaveBeenCalledOnce()
      expect(cb).not.toHaveBeenCalled()
      q.dispose()
    })

    it('should handle concurrent flush calls safely (second waits for first)', async () => {
      let resolveExtract!: () => void
      const extractPromise = new Promise<void>(res => { resolveExtract = res })
      const extractor = {
        extract: vi.fn().mockReturnValue(
          extractPromise.then(() => makeResult([makeFact('f1')]))
        ),
        mergeFacts: vi.fn()
      } as unknown as MemoryExtractor
      const cb = vi.fn()
      const q = new MemoryUpdateQueue(extractor, cb, 1000)

      q.enqueue(makeMessages(2))

      // Start two flush calls concurrently
      const p1 = q.flush()
      const p2 = q.flush()

      // Resolve the extractor
      resolveExtract()
      await Promise.all([p1, p2])

      // Extractor should only be called once (p2 waited and found nothing left)
      expect(extractor.extract).toHaveBeenCalledOnce()
      q.dispose()
    })

    it('should not throw when extractor rejects', async () => {
      const extractor = {
        extract: vi.fn().mockRejectedValue(new Error('LLM error')),
        mergeFacts: vi.fn()
      } as unknown as MemoryExtractor
      const cb = vi.fn()
      const q = new MemoryUpdateQueue(extractor, cb, 1000)

      q.enqueue(makeMessages(1))

      // Should not throw
      await expect(q.flush()).resolves.toBeUndefined()
      expect(cb).not.toHaveBeenCalled()
      q.dispose()
    })
  })

  // -------------------------------------------------------------------------
  // dispose()
  // -------------------------------------------------------------------------
  describe('dispose()', () => {
    it('should cancel the debounce timer so extractor is never called', async () => {
      const extractor = makeExtractor([makeFact('f1')])
      const q = new MemoryUpdateQueue(extractor, vi.fn(), 1000)

      q.enqueue(makeMessages(3))
      q.dispose()

      await vi.runAllTimersAsync()

      expect(extractor.extract).not.toHaveBeenCalled()
    })

    it('should clear pending messages on dispose', () => {
      const q = new MemoryUpdateQueue(makeExtractor(), vi.fn(), 1000)
      q.enqueue(makeMessages(5))

      expect(q.pendingCount).toBe(5)
      q.dispose()
      expect(q.hasPending).toBe(false)
      expect(q.pendingCount).toBe(0)
    })

    it('should be safe to call dispose multiple times', () => {
      const q = new MemoryUpdateQueue(makeExtractor(), vi.fn(), 1000)
      q.enqueue(makeMessages(2))
      expect(() => { q.dispose(); q.dispose() }).not.toThrow()
    })
  })

  // -------------------------------------------------------------------------
  // Debounce + flush interaction
  // -------------------------------------------------------------------------
  describe('debounce + flush interaction', () => {
    it('should process correctly when flush is called before debounce fires', async () => {
      const extractor = makeExtractor([makeFact('f1')])
      const cb = vi.fn()
      const q = new MemoryUpdateQueue(extractor, cb, 5000)

      q.enqueue(makeMessages(2))

      // Flush early — should process all pending messages
      await q.flush()

      expect(extractor.extract).toHaveBeenCalledOnce()
      expect(q.pendingCount).toBe(0)

      // Remaining timer fires but nothing left to process
      await vi.runAllTimersAsync()

      expect(extractor.extract).toHaveBeenCalledOnce()
      q.dispose()
    })

    it('should handle messages enqueued while flush is in progress', async () => {
      let resolveFirst!: () => void
      const firstExtractDone = new Promise<void>(res => { resolveFirst = res })

      const extractor = {
        extract: vi.fn()
          .mockReturnValueOnce(
            firstExtractDone.then(() => makeResult([makeFact('batch1')]))
          )
          .mockResolvedValueOnce(makeResult([makeFact('batch2')])),
        mergeFacts: vi.fn()
      } as unknown as MemoryExtractor

      const cb = vi.fn()
      const q = new MemoryUpdateQueue(extractor, cb, 1000)

      q.enqueue([{ role: 'user', content: 'first batch' }])

      const p1 = q.flush()

      // Enqueue more messages while first flush is in progress
      q.enqueue([{ role: 'user', content: 'second batch' }])

      resolveFirst()
      await p1

      // Second batch is still pending (enqueued while first flush ran)
      if (q.hasPending) {
        await q.flush()
      }

      expect(extractor.extract).toHaveBeenCalledTimes(2)
      expect(cb).toHaveBeenCalledTimes(2)
      q.dispose()
    })

    it('should use custom debounceMs', async () => {
      const extractor = makeExtractor([makeFact('f1')])
      const q = new MemoryUpdateQueue(extractor, vi.fn(), 200)

      q.enqueue(makeMessages(1))
      vi.advanceTimersByTime(199)
      expect(extractor.extract).not.toHaveBeenCalled()

      await vi.runAllTimersAsync()
      expect(extractor.extract).toHaveBeenCalledOnce()
      q.dispose()
    })
  })

  // -------------------------------------------------------------------------
  // hasPending / pendingCount
  // -------------------------------------------------------------------------
  describe('hasPending / pendingCount', () => {
    it('should reflect true hasPending after enqueue', () => {
      const q = new MemoryUpdateQueue(makeExtractor(), vi.fn(), 1000)
      expect(q.hasPending).toBe(false)
      q.enqueue([{ role: 'user', content: 'x' }])
      expect(q.hasPending).toBe(true)
      q.dispose()
    })

    it('should reflect false hasPending after flush', async () => {
      const q = new MemoryUpdateQueue(makeExtractor(), vi.fn(), 1000)
      q.enqueue([{ role: 'user', content: 'x' }])
      await q.flush()
      expect(q.hasPending).toBe(false)
      q.dispose()
    })

    it('should count messages correctly across multiple enqueue calls', () => {
      const q = new MemoryUpdateQueue(makeExtractor(), vi.fn(), 1000)
      q.enqueue(makeMessages(3))
      q.enqueue(makeMessages(2))
      expect(q.pendingCount).toBe(5)
      q.dispose()
    })
  })
})
