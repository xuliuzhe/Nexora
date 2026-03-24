import { describe, it, expect, vi, beforeEach } from 'vitest'
import { IPC } from '../../../src/shared/ipcChannels'

// Mock Electron's ipcMain and BrowserWindow before importing the bridge
const handlers: Record<string, (...args: unknown[]) => unknown> = {}
vi.mock('electron', () => ({
  ipcMain: {
    handle: vi.fn((channel: string, handler: (...args: unknown[]) => unknown) => {
      handlers[channel] = handler
    }),
  },
  BrowserWindow: {
    getAllWindows: vi.fn(() => []),
  },
}))

// Import AFTER mock is set up
const { registerSkillBridge } = await import('../../../src/main/bridge/skillBridge')

// Helper to invoke a handler as if Electron called it
async function invoke(channel: string, ...args: unknown[]): Promise<unknown> {
  const handler = handlers[channel]
  if (!handler) throw new Error(`No handler registered for channel: ${channel}`)
  return handler({} /* event */, ...args)
}

describe('registerSkillBridge (新接口)', () => {
  let skillRepo: any
  let skillVersionRepo: any
  let skillProposalRepo: any
  let skillLoader: any

  beforeEach(() => {
    for (const key of Object.keys(handlers)) delete handlers[key]

    skillRepo = {
      listAll: vi.fn(() => [{ id: '1', name: 'test' }]),
      getById: vi.fn((id: string) => (id === '1' ? { id: '1', name: 'test', content: 'c', version: 1 } : undefined)),
      create: vi.fn((data: any) => ({ id: '2', ...data })),
      updateContent: vi.fn(),
      update: vi.fn(),
      deleteById: vi.fn(),
      toggleActive: vi.fn(),
      getByNameAndWorkspace: vi.fn(),
    }
    skillVersionRepo = {
      listBySkill: vi.fn(() => []),
      getVersion: vi.fn((sid: string, v: number) => ({ skill_id: sid, version: v, content: 'old' })),
    }
    skillProposalRepo = {
      listPending: vi.fn(() => []),
      review: vi.fn(),
      getById: vi.fn((id: string) => ({ id, skill_id: '1', proposed_content: 'new', change_summary: 'fix' })),
    }
    skillLoader = {
      loadAll: vi.fn(),
      getAll: vi.fn(() => []),
    }

    registerSkillBridge({ skillRepo, skillVersionRepo, skillProposalRepo, skillLoader })
  })

  describe('SKILL_LIST', () => {
    it('returns all skills from skillRepo', async () => {
      const result = await invoke(IPC.SKILL_LIST)
      expect(skillRepo.listAll).toHaveBeenCalled()
      expect(result).toEqual([{ id: '1', name: 'test' }])
    })
  })

  describe('SKILL_GET', () => {
    it('returns skill by id', async () => {
      const result = await invoke(IPC.SKILL_GET, '1')
      expect(result).toEqual({ id: '1', name: 'test', content: 'c', version: 1 })
    })

    it('returns null for unknown id', async () => {
      const result = await invoke(IPC.SKILL_GET, 'nonexistent')
      expect(result).toBeNull()
    })
  })

  describe('SKILL_TOGGLE', () => {
    it('calls toggleActive on skillRepo', async () => {
      await invoke(IPC.SKILL_TOGGLE, '1', false)
      expect(skillRepo.toggleActive).toHaveBeenCalledWith('1', false)
    })
  })

  describe('SKILL_CREATE', () => {
    it('creates a new skill', async () => {
      const result = await invoke(IPC.SKILL_CREATE, {
        name: 'new-skill', displayName: 'New', description: 'd', content: 'c',
      })
      expect(skillRepo.create).toHaveBeenCalled()
      expect((result as any).name).toBe('new-skill')
    })
  })

  describe('SKILL_DELETE', () => {
    it('deletes by id', async () => {
      await invoke(IPC.SKILL_DELETE, '1')
      expect(skillRepo.deleteById).toHaveBeenCalledWith('1')
    })
  })

  describe('SKILL_VERSIONS', () => {
    it('returns version list', async () => {
      await invoke(IPC.SKILL_VERSIONS, '1')
      expect(skillVersionRepo.listBySkill).toHaveBeenCalledWith('1')
    })
  })

  describe('SKILL_ROLLBACK', () => {
    it('rollbacks to a specific version', async () => {
      await invoke(IPC.SKILL_ROLLBACK, '1', 2)
      expect(skillVersionRepo.getVersion).toHaveBeenCalledWith('1', 2)
      expect(skillRepo.updateContent).toHaveBeenCalledWith('1', 'old', 'Rollback to v2')
    })
  })

  describe('SKILL_PROPOSALS', () => {
    it('returns pending proposals', async () => {
      await invoke(IPC.SKILL_PROPOSALS)
      expect(skillProposalRepo.listPending).toHaveBeenCalled()
    })
  })

  describe('SKILL_PROPOSAL_REVIEW', () => {
    it('approves and applies content', async () => {
      await invoke(IPC.SKILL_PROPOSAL_REVIEW, 'p1', 'approved', 'user-1')
      expect(skillProposalRepo.review).toHaveBeenCalledWith('p1', 'approved', 'user-1')
      expect(skillRepo.updateContent).toHaveBeenCalledWith('1', 'new', 'fix')
    })

    it('rejects without applying', async () => {
      await invoke(IPC.SKILL_PROPOSAL_REVIEW, 'p1', 'rejected', 'user-1')
      expect(skillProposalRepo.review).toHaveBeenCalledWith('p1', 'rejected', 'user-1')
      expect(skillRepo.updateContent).not.toHaveBeenCalled()
    })
  })

  describe('SKILL_RELOAD_FILES', () => {
    it('syncs file skills to database', async () => {
      skillLoader.getAll.mockReturnValue([
        { name: 's1', description: 'd', content: 'c', skillFile: '/f', tags: [], allowedTools: [], allowedAgents: [] },
      ])
      skillRepo.getByNameAndWorkspace.mockReturnValue(undefined)

      const result = await invoke(IPC.SKILL_RELOAD_FILES) as any
      expect(skillLoader.loadAll).toHaveBeenCalled()
      expect(skillRepo.create).toHaveBeenCalled()
      expect(result.total).toBe(1)
      expect(result.synced).toBe(1)
    })
  })

  describe('deprecated channels not registered', () => {
    it('SKILL_INSTALL is not registered', () => {
      expect(handlers[IPC.SKILL_INSTALL]).toBeUndefined()
    })
    it('SKILL_UNINSTALL is not registered', () => {
      expect(handlers[IPC.SKILL_UNINSTALL]).toBeUndefined()
    })
  })

  describe('IPC channel constants', () => {
    it('new channels are correct', () => {
      expect(IPC.SKILL_CREATE).toBe('skill:create')
      expect(IPC.SKILL_UPDATE).toBe('skill:update')
      expect(IPC.SKILL_DELETE).toBe('skill:delete')
      expect(IPC.SKILL_VERSIONS).toBe('skill:versions')
      expect(IPC.SKILL_ROLLBACK).toBe('skill:rollback')
      expect(IPC.SKILL_PROPOSALS).toBe('skill:proposals')
      expect(IPC.SKILL_PROPOSAL_REVIEW).toBe('skill:proposal:review')
      expect(IPC.SKILL_RELOAD_FILES).toBe('skill:reload-files')
    })
  })
})
