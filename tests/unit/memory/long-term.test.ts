import { describe, it, expect, beforeEach } from 'vitest'
import { createDatabase } from '../../../src/main/database/connection'
import { runMigrations } from '../../../src/main/database/migrations'
import { createUserRepo } from '../../../src/main/database/repositories/userRepo'
import { createMemoryRepo } from '../../../src/main/database/repositories/memoryRepo'
import { LongTermMemory } from '../../../src/main/memory/LongTermMemory'

describe('LongTermMemory with FTS5', () => {
  let ltm: LongTermMemory
  let userId: string

  beforeEach(() => {
    const db = createDatabase(':memory:')
    runMigrations(db)
    const userRepo = createUserRepo(db)
    const user = userRepo.create('Alice', 'tok-1')
    userId = user.id
    ltm = new LongTermMemory(createMemoryRepo(db))
  })

  it('should store and search memories via FTS5', async () => {
    await ltm.store({
      userId, category: 'knowledge',
      content: 'React 19 支持 Server Components 和 Suspense',
      keywords: 'React,Server Components,Suspense',
      importance: 8
    })
    await ltm.store({
      userId, category: 'experience',
      content: 'Python pytest 配合 fixture 做单元测试效果最好',
      keywords: 'Python,pytest,fixture,单元测试',
      importance: 7
    })

    const results = await ltm.search(userId, 'React Server')
    expect(results.length).toBeGreaterThan(0)
    expect(results[0].memory.content).toContain('React')
  })

  it('should fallback gracefully on empty query', async () => {
    await ltm.store({
      userId, category: 'summary', content: 'test memory',
      keywords: 'test', importance: 5
    })
    const results = await ltm.search(userId, '')
    expect(results.length).toBeGreaterThan(0)
  })

  it('should return relevance scores', async () => {
    await ltm.store({
      userId, category: 'knowledge', content: 'TypeScript generics guide',
      keywords: 'TypeScript,generics', importance: 8
    })
    const results = await ltm.search(userId, 'TypeScript')
    expect(results[0].relevance).toBeGreaterThan(0)
  })
})
