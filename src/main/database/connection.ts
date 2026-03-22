import Database from 'better-sqlite3'
import { createChildLogger } from '../logger'

const log = createChildLogger('database')

export function createDatabase(dbPath: string): Database.Database {
  const db = new Database(dbPath)
  db.pragma('journal_mode = WAL')
  db.pragma('foreign_keys = ON')
  log.info({ dbPath }, 'Database connected')
  return db
}
