import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { createDatabase } from '../../../src/main/database/connection'
import { runMigrations } from '../../../src/main/database/migrations'
import { SkillRepository } from '../../../src/main/skill/SkillRepository'
import type Database from 'better-sqlite3'

describe('SkillRepository', () => {
  let db: Database.Database
  let repo: SkillRepository

  beforeEach(() => {
    db = createDatabase(':memory:')
    runMigrations(db)
    repo = new SkillRepository(db)
  })

  afterEach(() => {
    db.close()
  })

  // ── getConfig ──────────────────────────────────────────────────────────────

  describe('getConfig', () => {
    it('returns null when no row exists', () => {
      expect(repo.getConfig('web_search')).toBeNull()
      expect(repo.getConfig('web_search', 'ws-1')).toBeNull()
    })

    it('returns global config when queried without workspaceId', () => {
      repo.setEnabled('web_search', true)
      const cfg = repo.getConfig('web_search')
      expect(cfg).not.toBeNull()
      expect(cfg!.name).toBe('web_search')
      expect(cfg!.enabled).toBe(true)
      expect(cfg!.workspaceId).toBeNull()
    })

    it('returns workspace-specific config when it exists', () => {
      repo.setEnabled('web_search', true)           // global: enabled
      repo.setEnabled('web_search', false, 'ws-1')  // workspace: disabled
      const cfg = repo.getConfig('web_search', 'ws-1')
      expect(cfg!.enabled).toBe(false)
      expect(cfg!.workspaceId).toBe('ws-1')
    })

    it('falls back to global when workspace row is absent', () => {
      repo.setEnabled('web_search', false)  // only global row
      const cfg = repo.getConfig('web_search', 'ws-99')
      expect(cfg).not.toBeNull()
      expect(cfg!.enabled).toBe(false)
      expect(cfg!.workspaceId).toBeNull()  // came from global
    })

    it('does NOT return workspace row when queried without workspaceId', () => {
      repo.setEnabled('web_search', true, 'ws-1')
      expect(repo.getConfig('web_search')).toBeNull()
    })
  })

  // ── setEnabled ─────────────────────────────────────────────────────────────

  describe('setEnabled', () => {
    it('creates a global row (workspaceId IS NULL)', () => {
      repo.setEnabled('translator', true)
      const cfg = repo.getConfig('translator')
      expect(cfg).not.toBeNull()
      expect(cfg!.enabled).toBe(true)
      expect(cfg!.workspaceId).toBeNull()
    })

    it('creates a workspace-specific row', () => {
      repo.setEnabled('translator', false, 'ws-abc')
      const cfg = repo.getConfig('translator', 'ws-abc')
      expect(cfg!.enabled).toBe(false)
      expect(cfg!.workspaceId).toBe('ws-abc')
    })

    it('upserts (updates existing row without creating duplicate)', () => {
      repo.setEnabled('translator', true)
      repo.setEnabled('translator', false)
      const cfg = repo.getConfig('translator')
      expect(cfg!.enabled).toBe(false)
      // Only one row should exist
      const rows = db.prepare('SELECT * FROM skill_configs WHERE name = ?').all('translator')
      expect(rows).toHaveLength(1)
    })

    it('global and workspace rows can coexist', () => {
      repo.setEnabled('translator', true)
      repo.setEnabled('translator', false, 'ws-x')
      const rows = db.prepare('SELECT * FROM skill_configs WHERE name = ?').all('translator')
      expect(rows).toHaveLength(2)
    })
  })

  // ── listConfigs ────────────────────────────────────────────────────────────

  describe('listConfigs', () => {
    it('returns empty array when no rows', () => {
      expect(repo.listConfigs()).toEqual([])
      expect(repo.listConfigs('ws-1')).toEqual([])
    })

    it('without workspaceId returns all rows (global + workspace)', () => {
      repo.setEnabled('a', true)
      repo.setEnabled('b', false, 'ws-1')
      repo.setEnabled('c', true, 'ws-2')
      const all = repo.listConfigs()
      expect(all).toHaveLength(3)
    })

    it('with workspaceId returns only that workspace rows', () => {
      repo.setEnabled('a', true)           // global
      repo.setEnabled('b', false, 'ws-1')  // ws-1
      repo.setEnabled('c', true, 'ws-2')   // ws-2
      const ws1 = repo.listConfigs('ws-1')
      expect(ws1).toHaveLength(1)
      expect(ws1[0].name).toBe('b')
      expect(ws1[0].workspaceId).toBe('ws-1')
    })

    it('returns configs ordered by name', () => {
      repo.setEnabled('zebra', true)
      repo.setEnabled('apple', false)
      repo.setEnabled('mango', true)
      const all = repo.listConfigs()
      const names = all.map(c => c.name)
      expect(names).toEqual(['apple', 'mango', 'zebra'])
    })

    it('maps enabled integer to boolean', () => {
      repo.setEnabled('skill1', true)
      repo.setEnabled('skill2', false)
      const all = repo.listConfigs()
      const skill1 = all.find(c => c.name === 'skill1')!
      const skill2 = all.find(c => c.name === 'skill2')!
      expect(typeof skill1.enabled).toBe('boolean')
      expect(skill1.enabled).toBe(true)
      expect(skill2.enabled).toBe(false)
    })
  })

  // ── setConfig ──────────────────────────────────────────────────────────────

  describe('setConfig', () => {
    it('stores config JSON globally', () => {
      repo.setConfig('web_search', '{"maxResults":10}')
      const cfg = repo.getConfig('web_search')
      expect(cfg!.configJson).toBe('{"maxResults":10}')
    })

    it('stores config JSON for a workspace', () => {
      repo.setConfig('web_search', '{"maxResults":5}', 'ws-1')
      const cfg = repo.getConfig('web_search', 'ws-1')
      expect(cfg!.configJson).toBe('{"maxResults":5}')
    })

    it('upserts config JSON without clobbering enabled', () => {
      repo.setEnabled('web_search', false)
      repo.setConfig('web_search', '{"maxResults":20}')
      const cfg = repo.getConfig('web_search')
      expect(cfg!.enabled).toBe(false)
      expect(cfg!.configJson).toBe('{"maxResults":20}')
    })

    it('updates config JSON on second call', () => {
      repo.setConfig('web_search', '{"v":1}')
      repo.setConfig('web_search', '{"v":2}')
      const cfg = repo.getConfig('web_search')
      expect(cfg!.configJson).toBe('{"v":2}')
      const rows = db.prepare('SELECT * FROM skill_configs WHERE name = ?').all('web_search')
      expect(rows).toHaveLength(1)
    })
  })

  // ── deleteConfig ───────────────────────────────────────────────────────────

  describe('deleteConfig', () => {
    it('deletes global row', () => {
      repo.setEnabled('skill1', true)
      repo.deleteConfig('skill1')
      expect(repo.getConfig('skill1')).toBeNull()
    })

    it('deletes workspace-specific row', () => {
      repo.setEnabled('skill1', true, 'ws-1')
      repo.deleteConfig('skill1', 'ws-1')
      expect(repo.getConfig('skill1', 'ws-1')).toBeNull()
    })

    it('deleting workspace row leaves global row intact', () => {
      repo.setEnabled('skill1', true)            // global
      repo.setEnabled('skill1', false, 'ws-1')   // workspace
      repo.deleteConfig('skill1', 'ws-1')
      expect(repo.getConfig('skill1')).not.toBeNull()  // global still there
      // workspace query now falls back to global
      expect(repo.getConfig('skill1', 'ws-1')!.workspaceId).toBeNull()
    })

    it('deleting non-existent row does not throw', () => {
      expect(() => repo.deleteConfig('nonexistent')).not.toThrow()
      expect(() => repo.deleteConfig('nonexistent', 'ws-x')).not.toThrow()
    })
  })

  // ── workspace isolation ────────────────────────────────────────────────────

  describe('workspace isolation', () => {
    it('different workspaces have independent configs', () => {
      repo.setEnabled('feature_x', true, 'ws-a')
      repo.setEnabled('feature_x', false, 'ws-b')
      expect(repo.getConfig('feature_x', 'ws-a')!.enabled).toBe(true)
      expect(repo.getConfig('feature_x', 'ws-b')!.enabled).toBe(false)
    })

    it('global row is shared across all workspace fallbacks', () => {
      repo.setEnabled('shared_skill', true)
      expect(repo.getConfig('shared_skill', 'ws-1')!.enabled).toBe(true)
      expect(repo.getConfig('shared_skill', 'ws-2')!.enabled).toBe(true)
      expect(repo.getConfig('shared_skill', 'ws-3')!.enabled).toBe(true)
    })
  })
})
