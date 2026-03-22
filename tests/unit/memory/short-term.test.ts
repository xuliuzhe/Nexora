import { describe, it, expect } from 'vitest'
import { ShortTermMemory } from '../../../src/main/memory/ShortTermMemory'

describe('ShortTermMemory', () => {
  it('should store and retrieve messages', () => {
    const stm = new ShortTermMemory(1000)
    stm.add({ role: 'user', content: 'hello' })
    stm.add({ role: 'assistant', content: 'hi there' })
    expect(stm.getMessages()).toHaveLength(2)
  })

  it('should trim old messages when exceeding token estimate', () => {
    const stm = new ShortTermMemory(50)
    for (let i = 0; i < 20; i++) {
      stm.add({ role: 'user', content: `message ${i} with some extra content padding` })
    }
    expect(stm.getMessages().length).toBeLessThan(20)
    expect(stm.getMessages().length).toBeGreaterThan(1)
  })

  it('should clear all messages', () => {
    const stm = new ShortTermMemory()
    stm.add({ role: 'user', content: 'test' })
    stm.clear()
    expect(stm.getMessages()).toHaveLength(0)
  })

  it('should return recent messages', () => {
    const stm = new ShortTermMemory()
    for (let i = 0; i < 10; i++) {
      stm.add({ role: 'user', content: `msg ${i}` })
    }
    const recent = stm.getRecentMessages(3)
    expect(recent).toHaveLength(3)
    expect(recent[0].content).toBe('msg 7')
  })
})
