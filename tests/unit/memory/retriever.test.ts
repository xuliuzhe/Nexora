import { describe, it, expect, beforeEach } from 'vitest'
import { createDatabase } from '../../../src/main/database/connection'
import { runMigrations } from '../../../src/main/database/migrations'
import { createUserRepo } from '../../../src/main/database/repositories/userRepo'
import { createMemoryRepo } from '../../../src/main/database/repositories/memoryRepo'
import { ShortTermMemory } from '../../../src/main/memory/ShortTermMemory'
import { LongTermMemory } from '../../../src/main/memory/LongTermMemory'
import { MemoryRetriever } from '../../../src/main/memory/MemoryRetriever'

describe('MemoryRetriever', () => {
  let retriever: MemoryRetriever
  let userId: string

  beforeEach(() => {
    const db = createDatabase(':memory:')
    runMigrations(db)
    const user = createUserRepo(db).create('Alice', 'tok-1')
    userId = user.id
    const stm = new ShortTermMemory()
    stm.add({ role: 'user', content: 'What is React?' })
    stm.add({ role: 'assistant', content: 'React is a JS library' })
    const ltm = new LongTermMemory(createMemoryRepo(db))
    retriever = new MemoryRetriever(stm, ltm)
  })

  it('should combine short-term and long-term context', async () => {
    const context = await retriever.getRelevantContext(userId, 'React')
    expect(context.length).toBeGreaterThanOrEqual(2) // at least short-term messages
    expect(context.some(c => c.includes('[user]'))).toBe(true)
  })
})
