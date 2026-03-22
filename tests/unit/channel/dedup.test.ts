import { describe, it, expect } from 'vitest'
import { MessageDedup } from '../../../src/main/channel/dedup'

describe('MessageDedup', () => {
  it('should detect duplicate messages', () => {
    const dedup = new MessageDedup()
    expect(dedup.isDuplicate('msg-1')).toBe(false)
    expect(dedup.isDuplicate('msg-1')).toBe(true)
    expect(dedup.isDuplicate('msg-2')).toBe(false)
    dedup.dispose()
  })

  it('should clean up on dispose', () => {
    const dedup = new MessageDedup()
    dedup.isDuplicate('msg-1')
    dedup.dispose()
    // After dispose, internal map is cleared
  })
})
