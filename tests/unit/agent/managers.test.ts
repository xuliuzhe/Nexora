import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { AgentBus } from '../../../src/main/agent/AgentBus'
import { ResearchManager } from '../../../src/main/agent/builtin/managers/ResearchManager'
import { DevManager } from '../../../src/main/agent/builtin/managers/DevManager'
import { ContentManager } from '../../../src/main/agent/builtin/managers/ContentManager'
import { DataManager } from '../../../src/main/agent/builtin/managers/DataManager'
import { ManagerAgent } from '../../../src/main/agent/ManagerAgent'

describe('Manager Agents', () => {
  let bus: AgentBus

  beforeEach(() => {
    bus = new AgentBus()
  })

  afterEach(() => {
    bus.dispose()
  })

  describe('ResearchManager', () => {
    it('should have correct name', () => {
      const mgr = new ResearchManager(bus)
      expect(mgr.config.name).toBe('research_mgr')
    })

    it('should have correct capabilities', () => {
      const mgr = new ResearchManager(bus)
      expect(mgr.config.capabilities).toContain('research')
      expect(mgr.config.capabilities).toContain('analysis')
      expect(mgr.config.capabilities).toContain('report')
    })

    it('should use main execution', () => {
      const mgr = new ResearchManager(bus)
      expect(mgr.config.execution).toBe('main')
    })

    it('should set directorName to "director"', () => {
      const mgr = new ResearchManager(bus)
      expect(mgr.directorName).toBe('director')
    })

    it('should have layer = "manager"', () => {
      const mgr = new ResearchManager(bus)
      expect(mgr.layer).toBe('manager')
    })

    it('should be an instance of ManagerAgent', () => {
      const mgr = new ResearchManager(bus)
      expect(mgr).toBeInstanceOf(ManagerAgent)
    })

    it('should have a non-empty description', () => {
      const mgr = new ResearchManager(bus)
      expect(mgr.config.description.length).toBeGreaterThan(0)
    })

    it('should have a non-empty systemPrompt', () => {
      const mgr = new ResearchManager(bus)
      expect(mgr.config.systemPrompt.length).toBeGreaterThan(0)
    })
  })

  describe('DevManager', () => {
    it('should have correct name', () => {
      const mgr = new DevManager(bus)
      expect(mgr.config.name).toBe('dev_mgr')
    })

    it('should have correct capabilities', () => {
      const mgr = new DevManager(bus)
      expect(mgr.config.capabilities).toContain('coding')
      expect(mgr.config.capabilities).toContain('testing')
      expect(mgr.config.capabilities).toContain('deployment')
    })

    it('should use main execution', () => {
      const mgr = new DevManager(bus)
      expect(mgr.config.execution).toBe('main')
    })

    it('should set directorName to "director"', () => {
      const mgr = new DevManager(bus)
      expect(mgr.directorName).toBe('director')
    })

    it('should have layer = "manager"', () => {
      const mgr = new DevManager(bus)
      expect(mgr.layer).toBe('manager')
    })

    it('should be an instance of ManagerAgent', () => {
      const mgr = new DevManager(bus)
      expect(mgr).toBeInstanceOf(ManagerAgent)
    })

    it('should have a non-empty description', () => {
      const mgr = new DevManager(bus)
      expect(mgr.config.description.length).toBeGreaterThan(0)
    })

    it('should have a non-empty systemPrompt', () => {
      const mgr = new DevManager(bus)
      expect(mgr.config.systemPrompt.length).toBeGreaterThan(0)
    })
  })

  describe('ContentManager', () => {
    it('should have correct name', () => {
      const mgr = new ContentManager(bus)
      expect(mgr.config.name).toBe('content_mgr')
    })

    it('should have correct capabilities', () => {
      const mgr = new ContentManager(bus)
      expect(mgr.config.capabilities).toContain('writing')
      expect(mgr.config.capabilities).toContain('design')
      expect(mgr.config.capabilities).toContain('presentation')
    })

    it('should use main execution', () => {
      const mgr = new ContentManager(bus)
      expect(mgr.config.execution).toBe('main')
    })

    it('should set directorName to "director"', () => {
      const mgr = new ContentManager(bus)
      expect(mgr.directorName).toBe('director')
    })

    it('should have layer = "manager"', () => {
      const mgr = new ContentManager(bus)
      expect(mgr.layer).toBe('manager')
    })

    it('should be an instance of ManagerAgent', () => {
      const mgr = new ContentManager(bus)
      expect(mgr).toBeInstanceOf(ManagerAgent)
    })

    it('should have a non-empty description', () => {
      const mgr = new ContentManager(bus)
      expect(mgr.config.description.length).toBeGreaterThan(0)
    })

    it('should have a non-empty systemPrompt', () => {
      const mgr = new ContentManager(bus)
      expect(mgr.config.systemPrompt.length).toBeGreaterThan(0)
    })
  })

  describe('DataManager', () => {
    it('should have correct name', () => {
      const mgr = new DataManager(bus)
      expect(mgr.config.name).toBe('data_mgr')
    })

    it('should have correct capabilities', () => {
      const mgr = new DataManager(bus)
      expect(mgr.config.capabilities).toContain('data-analysis')
      expect(mgr.config.capabilities).toContain('visualization')
      expect(mgr.config.capabilities).toContain('modeling')
    })

    it('should use main execution', () => {
      const mgr = new DataManager(bus)
      expect(mgr.config.execution).toBe('main')
    })

    it('should set directorName to "director"', () => {
      const mgr = new DataManager(bus)
      expect(mgr.directorName).toBe('director')
    })

    it('should have layer = "manager"', () => {
      const mgr = new DataManager(bus)
      expect(mgr.layer).toBe('manager')
    })

    it('should be an instance of ManagerAgent', () => {
      const mgr = new DataManager(bus)
      expect(mgr).toBeInstanceOf(ManagerAgent)
    })

    it('should have a non-empty description', () => {
      const mgr = new DataManager(bus)
      expect(mgr.config.description.length).toBeGreaterThan(0)
    })

    it('should have a non-empty systemPrompt', () => {
      const mgr = new DataManager(bus)
      expect(mgr.config.systemPrompt.length).toBeGreaterThan(0)
    })
  })

  describe('all managers share common traits', () => {
    it('all managers should have empty tools array', () => {
      const managers = [
        new ResearchManager(bus),
        new DevManager(bus),
        new ContentManager(bus),
        new DataManager(bus),
      ]
      for (const mgr of managers) {
        expect(mgr.config.tools).toEqual([])
      }
    })

    it('all managers should have distinct names', () => {
      const managers = [
        new ResearchManager(bus),
        new DevManager(bus),
        new ContentManager(bus),
        new DataManager(bus),
      ]
      const names = managers.map((m) => m.config.name)
      const unique = new Set(names)
      expect(unique.size).toBe(4)
    })

    it('all managers should report directorName as "director"', () => {
      const managers = [
        new ResearchManager(bus),
        new DevManager(bus),
        new ContentManager(bus),
        new DataManager(bus),
      ]
      for (const mgr of managers) {
        expect(mgr.directorName).toBe('director')
      }
    })

    it('all managers should start with no registered workers', () => {
      const managers = [
        new ResearchManager(bus),
        new DevManager(bus),
        new ContentManager(bus),
        new DataManager(bus),
      ]
      for (const mgr of managers) {
        expect(mgr.listWorkers()).toHaveLength(0)
      }
    })
  })
})
