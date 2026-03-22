import { describe, it, expect, afterEach } from 'vitest'
import { createDatabase } from '../../../src/main/database/connection'
import { existsSync, unlinkSync } from 'fs'
import { join } from 'path'
import { tmpdir } from 'os'

describe('Database Connection', () => {
  const tmpDb = join(tmpdir(), 'nexora-test-wal.db')

  afterEach(() => {
    // Clean up temp files
    for (const suffix of ['', '-wal', '-shm']) {
      const p = tmpDb + suffix
      if (existsSync(p)) unlinkSync(p)
    }
  })

  it('should create in-memory database', () => {
    const db = createDatabase(':memory:')
    expect(db).toBeDefined()
    db.close()
  })

  it('should enable WAL mode', () => {
    const db = createDatabase(tmpDb)
    const result = db.pragma('journal_mode') as { journal_mode: string }[]
    expect(result[0].journal_mode).toBe('wal')
    db.close()
  })

  it('should support FTS5', () => {
    const db = createDatabase(':memory:')
    db.exec("CREATE VIRTUAL TABLE test_fts USING fts5(content)")
    db.prepare("INSERT INTO test_fts VALUES ('hello world')").run()
    const row = db.prepare("SELECT * FROM test_fts WHERE test_fts MATCH 'hello'").get()
    expect(row).toBeDefined()
    db.close()
  })
})
