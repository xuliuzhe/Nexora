import { describe, it, expect, vi, beforeEach } from 'vitest'
import { IPC } from '../../../src/shared/ipcChannels'

// Mock Electron's ipcMain before importing the bridge
const handlers: Record<string, (...args: unknown[]) => unknown> = {}
vi.mock('electron', () => ({
  ipcMain: {
    handle: vi.fn((channel: string, handler: (...args: unknown[]) => unknown) => {
      handlers[channel] = handler
    }),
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

describe('registerSkillBridge', () => {
  const mockSkillA = {
    name: 'web_search',
    description: 'Search the web',
    version: '1.0.0',
    author: 'test',
    allowedTools: [],
    allowedAgents: ['ResearchAgent'],
    tags: ['search'],
    content: 'Do searches.',
    skillDir: '/skills/builtin/web_search',
    skillFile: '/skills/builtin/web_search/SKILL.md',
    category: 'builtin' as const,
    enabled: true,
  }
  const mockSkillB = {
    ...mockSkillA,
    name: 'translator',
    description: 'Translate text',
    enabled: false,
  }

  let skillLoader: {
    getAll: ReturnType<typeof vi.fn>
    setEnabled: ReturnType<typeof vi.fn>
  }
  let skillRepo: {
    listConfigs: ReturnType<typeof vi.fn>
    setEnabled: ReturnType<typeof vi.fn>
  }

  beforeEach(() => {
    // Reset handlers between tests
    for (const key of Object.keys(handlers)) {
      delete handlers[key]
    }

    skillLoader = {
      getAll: vi.fn(() => [mockSkillA, mockSkillB]),
      setEnabled: vi.fn(),
    }
    skillRepo = {
      listConfigs: vi.fn(() => []),
      setEnabled: vi.fn(),
    }

    registerSkillBridge(skillLoader as any, skillRepo as any)
  })

  // ── SKILL_LIST ──────────────────────────────────────────────────────────────

  describe('SKILL_LIST', () => {
    it('returns all skills from skillLoader', async () => {
      const result = await invoke(IPC.SKILL_LIST)
      expect(result).toEqual([mockSkillA, mockSkillB])
    })

    it('syncs enabled state from DB before returning', async () => {
      skillRepo.listConfigs.mockReturnValue([
        { name: 'web_search', enabled: false, workspaceId: null, configJson: null },
        { name: 'translator', enabled: true, workspaceId: null, configJson: null },
      ])

      await invoke(IPC.SKILL_LIST)

      expect(skillLoader.setEnabled).toHaveBeenCalledWith('web_search', false)
      expect(skillLoader.setEnabled).toHaveBeenCalledWith('translator', true)
    })

    it('calls listConfigs without a workspaceId (global configs)', async () => {
      await invoke(IPC.SKILL_LIST)
      expect(skillRepo.listConfigs).toHaveBeenCalledWith()
    })

    it('returns empty array when no skills are loaded', async () => {
      skillLoader.getAll.mockReturnValue([])
      const result = await invoke(IPC.SKILL_LIST)
      expect(result).toEqual([])
    })
  })

  // ── SKILL_GET ───────────────────────────────────────────────────────────────

  describe('SKILL_GET', () => {
    it('returns skill by name', async () => {
      const result = await invoke(IPC.SKILL_GET, 'web_search')
      expect(result).toEqual(mockSkillA)
    })

    it('returns null for unknown skill name', async () => {
      const result = await invoke(IPC.SKILL_GET, 'nonexistent')
      expect(result).toBeNull()
    })

    it('returns second skill by name', async () => {
      const result = await invoke(IPC.SKILL_GET, 'translator')
      expect(result).toEqual(mockSkillB)
    })
  })

  // ── SKILL_TOGGLE ────────────────────────────────────────────────────────────

  describe('SKILL_TOGGLE', () => {
    it('persists enabled state via skillRepo and updates skillLoader', async () => {
      await invoke(IPC.SKILL_TOGGLE, 'web_search', false)
      expect(skillRepo.setEnabled).toHaveBeenCalledWith('web_search', false, undefined)
      expect(skillLoader.setEnabled).toHaveBeenCalledWith('web_search', false)
    })

    it('persists enabled=true', async () => {
      await invoke(IPC.SKILL_TOGGLE, 'translator', true)
      expect(skillRepo.setEnabled).toHaveBeenCalledWith('translator', true, undefined)
      expect(skillLoader.setEnabled).toHaveBeenCalledWith('translator', true)
    })

    it('passes optional workspaceId to skillRepo', async () => {
      await invoke(IPC.SKILL_TOGGLE, 'web_search', false, 'ws-123')
      expect(skillRepo.setEnabled).toHaveBeenCalledWith('web_search', false, 'ws-123')
      // skillLoader doesn't receive workspaceId
      expect(skillLoader.setEnabled).toHaveBeenCalledWith('web_search', false)
    })

    it('returns undefined (no meaningful return value)', async () => {
      const result = await invoke(IPC.SKILL_TOGGLE, 'web_search', true)
      expect(result).toBeUndefined()
    })
  })

  // ── SKILL_INSTALL (stub) ────────────────────────────────────────────────────

  describe('SKILL_INSTALL', () => {
    it('returns success=false with not-implemented error', async () => {
      const result = await invoke(IPC.SKILL_INSTALL, '/tmp/skill.zip')
      expect(result).toEqual({ success: false, error: 'Not implemented yet' })
    })

    it('stub ignores all arguments', async () => {
      const r1 = await invoke(IPC.SKILL_INSTALL, 'whatever')
      const r2 = await invoke(IPC.SKILL_INSTALL)
      expect(r1).toEqual(r2)
    })
  })

  // ── SKILL_UNINSTALL (stub) ──────────────────────────────────────────────────

  describe('SKILL_UNINSTALL', () => {
    it('returns success=false with not-implemented error', async () => {
      const result = await invoke(IPC.SKILL_UNINSTALL, 'web_search')
      expect(result).toEqual({ success: false, error: 'Not implemented yet' })
    })

    it('stub ignores all arguments', async () => {
      const r1 = await invoke(IPC.SKILL_UNINSTALL, 'any-skill')
      const r2 = await invoke(IPC.SKILL_UNINSTALL)
      expect(r1).toEqual(r2)
    })
  })

  // ── IPC channel name constants ──────────────────────────────────────────────

  describe('IPC channel constants', () => {
    it('SKILL_LIST is skill:list', () => {
      expect(IPC.SKILL_LIST).toBe('skill:list')
    })
    it('SKILL_GET is skill:get', () => {
      expect(IPC.SKILL_GET).toBe('skill:get')
    })
    it('SKILL_TOGGLE is skill:toggle', () => {
      expect(IPC.SKILL_TOGGLE).toBe('skill:toggle')
    })
    it('SKILL_INSTALL is skill:install', () => {
      expect(IPC.SKILL_INSTALL).toBe('skill:install')
    })
    it('SKILL_UNINSTALL is skill:uninstall', () => {
      expect(IPC.SKILL_UNINSTALL).toBe('skill:uninstall')
    })
  })
})
