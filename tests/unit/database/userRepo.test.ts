import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { createDatabase } from '../../../src/main/database/connection'
import { runMigrations } from '../../../src/main/database/migrations'
import { createUserRepo } from '../../../src/main/database/repositories/userRepo'
import type Database from 'better-sqlite3'

describe('UserRepo', () => {
  let db: Database.Database
  let repo: ReturnType<typeof createUserRepo>

  beforeEach(() => {
    db = createDatabase(':memory:')
    runMigrations(db)
    repo = createUserRepo(db)
  })

  afterEach(() => { db.close() })

  it('should create and retrieve user', () => {
    const user = repo.create('Alice', 'token-abc')
    expect(user.name).toBe('Alice')
    expect(repo.getByToken('token-abc')).toBeDefined()
  })

  it('should list all users', () => {
    repo.create('Alice', 'token-1')
    repo.create('Bob', 'token-2')
    expect(repo.list()).toHaveLength(2)
  })

  it('should delete user and cascade', () => {
    const user = repo.create('Alice', 'token-1')
    repo.delete(user.id)
    expect(repo.getById(user.id)).toBeUndefined()
  })

  it('should count users', () => {
    expect(repo.count()).toBe(0)
    repo.create('Alice', 'token-1')
    expect(repo.count()).toBe(1)
  })

  it('should update agent config', () => {
    const user = repo.create('Alice', 'token-1')
    repo.updateAgentConfig(user.id, { model: 'claude' })
    const updated = repo.getById(user.id)!
    expect(JSON.parse(updated.agent_config)).toEqual({ model: 'claude' })
  })
})
