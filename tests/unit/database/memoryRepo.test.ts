import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { createDatabase } from '../../../src/main/database/connection'
import { runMigrations } from '../../../src/main/database/migrations'
import { createUserRepo } from '../../../src/main/database/repositories/userRepo'
import { createMemoryRepo } from '../../../src/main/database/repositories/memoryRepo'
import type Database from 'better-sqlite3'

describe('MemoryRepo FTS5', () => {
  let db: Database.Database
  let memoryRepo: ReturnType<typeof createMemoryRepo>
  let userId: string

  beforeEach(() => {
    db = createDatabase(':memory:')
    runMigrations(db)
    const userRepo = createUserRepo(db)
    const user = userRepo.create('Alice', 'tok-1')
    userId = user.id
    memoryRepo = createMemoryRepo(db)
  })

  afterEach(() => { db.close() })

  it('should store and FTS5 search memories', () => {
    memoryRepo.create({
      userId, category: 'knowledge', content: 'React 19 supports server components',
      keywords: 'react,server,components', importance: 8
    })
    memoryRepo.create({
      userId, category: 'experience', content: 'Python pytest is the best testing framework',
      keywords: 'python,pytest,testing', importance: 7
    })

    const results = memoryRepo.search(userId, 'react server')
    expect(results.length).toBeGreaterThan(0)
    expect(results[0].content).toContain('React')
  })

  it('should not return other users memories', () => {
    memoryRepo.create({
      userId, category: 'knowledge', content: 'TypeScript 5.8',
      keywords: 'typescript', importance: 5
    })
    const results = memoryRepo.search('other-user-id', 'typescript')
    expect(results).toHaveLength(0)
  })

  it('should increment access count', () => {
    const mem = memoryRepo.create({
      userId, category: 'knowledge', content: 'test memory',
      keywords: 'test', importance: 5
    })
    expect(mem.access_count).toBe(0)
    memoryRepo.incrementAccess(mem.id)
    const updated = memoryRepo.getById(mem.id)!
    expect(updated.access_count).toBe(1)
  })

  it('should filter by category', () => {
    memoryRepo.create({ userId, category: 'knowledge', content: 'k1', keywords: '', importance: 5 })
    memoryRepo.create({ userId, category: 'preference', content: 'p1', keywords: '', importance: 5 })
    const knowledge = memoryRepo.getByUserId(userId, 'knowledge')
    expect(knowledge).toHaveLength(1)
    expect(knowledge[0].category).toBe('knowledge')
  })

  it('should count memories by user', () => {
    expect(memoryRepo.countByUser(userId)).toBe(0)
    memoryRepo.create({ userId, category: 'knowledge', content: 'c1', keywords: '', importance: 5 })
    expect(memoryRepo.countByUser(userId)).toBe(1)
  })

  it('should delete memory and FTS entry', () => {
    const mem = memoryRepo.create({
      userId, category: 'knowledge', content: 'deletable content',
      keywords: 'delete', importance: 5
    })
    memoryRepo.delete(mem.id)
    expect(memoryRepo.getById(mem.id)).toBeUndefined()
    const searchResults = memoryRepo.search(userId, 'deletable')
    expect(searchResults).toHaveLength(0)
  })
})
