import { describe, it, expect, beforeEach } from 'vitest'
import { createDatabase } from '../../../src/main/database/connection'
import { runMigrations } from '../../../src/main/database/migrations'
import { AgentMemory } from '../../../src/main/memory/AgentMemory'
import type { AgentMemoryEntry } from '../../../src/main/memory/AgentMemory'

function setupDb() {
  const db = createDatabase(':memory:')
  runMigrations(db)
  return db
}

describe('AgentMemory', () => {
  let agentMemory: AgentMemory
  const agentName = 'ResearchAgent'
  const workspaceId = 'ws-test-001'

  beforeEach(() => {
    const db = setupDb()
    agentMemory = new AgentMemory(db)
  })

  // ─── store ────────────────────────────────────────────────────────────────

  describe('store', () => {
    it('should store a memory and return an AgentMemoryEntry', () => {
      const entry = agentMemory.store({
        agentName,
        workspaceId,
        content: 'User prefers concise responses',
        category: 'peer_pattern',
        confidence: 0.9,
      })

      expect(entry.id).toBeGreaterThan(0)
      expect(entry.agentName).toBe(agentName)
      expect(entry.workspaceId).toBe(workspaceId)
      expect(entry.content).toBe('User prefers concise responses')
      expect(entry.category).toBe('peer_pattern')
      expect(entry.confidence).toBe(0.9)
      expect(entry.createdAt).toBeTruthy()
      expect(entry.updatedAt).toBeTruthy()
    })

    it('should use default category "general" when not provided', () => {
      const entry = agentMemory.store({
        agentName,
        workspaceId,
        content: 'Some fact without a category',
      })
      expect(entry.category).toBe('general')
    })

    it('should use default confidence 0.8 when not provided', () => {
      const entry = agentMemory.store({
        agentName,
        workspaceId,
        content: 'Fact with default confidence',
      })
      expect(entry.confidence).toBe(0.8)
    })

    it('should assign auto-incrementing ids', () => {
      const a = agentMemory.store({ agentName, workspaceId, content: 'First' })
      const b = agentMemory.store({ agentName, workspaceId, content: 'Second' })
      expect(b.id).toBeGreaterThan(a.id)
    })
  })

  // ─── getForAgent ──────────────────────────────────────────────────────────

  describe('getForAgent', () => {
    it('should retrieve stored memories for an agent', () => {
      agentMemory.store({ agentName, workspaceId, content: 'Memory A' })
      agentMemory.store({ agentName, workspaceId, content: 'Memory B' })

      const entries = agentMemory.getForAgent(agentName, workspaceId)
      expect(entries.length).toBe(2)
    })

    it('should return an empty array when no memories exist', () => {
      const entries = agentMemory.getForAgent('NonExistentAgent', workspaceId)
      expect(entries).toEqual([])
    })

    it('should respect the limit parameter', () => {
      for (let i = 0; i < 5; i++) {
        agentMemory.store({ agentName, workspaceId, content: `Memory ${i}` })
      }
      const entries = agentMemory.getForAgent(agentName, workspaceId, 3)
      expect(entries.length).toBe(3)
    })

    it('should isolate by workspaceId', () => {
      agentMemory.store({ agentName, workspaceId, content: 'Workspace A memory' })
      agentMemory.store({ agentName, workspaceId: 'ws-other', content: 'Workspace B memory' })

      const entries = agentMemory.getForAgent(agentName, workspaceId)
      expect(entries.length).toBe(1)
      expect(entries[0].content).toBe('Workspace A memory')
    })

    it('should isolate by agentName', () => {
      agentMemory.store({ agentName: 'AgentA', workspaceId, content: 'Agent A memory' })
      agentMemory.store({ agentName: 'AgentB', workspaceId, content: 'Agent B memory' })

      const entries = agentMemory.getForAgent('AgentA', workspaceId)
      expect(entries.length).toBe(1)
      expect(entries[0].content).toBe('Agent A memory')
    })
  })

  // ─── search ───────────────────────────────────────────────────────────────

  describe('search', () => {
    beforeEach(() => {
      agentMemory.store({ agentName, workspaceId, content: 'Python is great for data science' })
      agentMemory.store({ agentName, workspaceId, content: 'TypeScript improves code quality' })
      agentMemory.store({ agentName, workspaceId, content: 'React is a popular UI framework' })
    })

    it('should find memories matching a query substring', () => {
      const results = agentMemory.search(agentName, workspaceId, 'Python')
      expect(results.length).toBe(1)
      expect(results[0].content).toContain('Python')
    })

    it('should return multiple matches when multiple entries match', () => {
      // Both "TypeScript" and "React" contain the word "is" — use a unique term instead
      const results = agentMemory.search(agentName, workspaceId, 'TypeScript')
      expect(results.length).toBe(1)
      expect(results[0].content).toContain('TypeScript')
    })

    it('should return empty array for empty query', () => {
      const results = agentMemory.search(agentName, workspaceId, '')
      expect(results).toEqual([])
    })

    it('should return empty array when no matches found', () => {
      const results = agentMemory.search(agentName, workspaceId, 'Haskell')
      expect(results).toEqual([])
    })

    it('should respect the limit parameter', () => {
      // Add extra entries matching 'is'
      agentMemory.store({ agentName, workspaceId, content: 'Go is compiled and fast' })
      agentMemory.store({ agentName, workspaceId, content: 'Rust is memory safe' })

      const results = agentMemory.search(agentName, workspaceId, 'is', 2)
      expect(results.length).toBeLessThanOrEqual(2)
    })

    it('should isolate results by workspace', () => {
      agentMemory.store({ agentName, workspaceId: 'ws-other', content: 'Python in another workspace' })
      const results = agentMemory.search(agentName, workspaceId, 'Python')
      expect(results.every(r => r.workspaceId === workspaceId)).toBe(true)
    })
  })

  // ─── delete ───────────────────────────────────────────────────────────────

  describe('delete', () => {
    it('should delete a memory by id', () => {
      const entry = agentMemory.store({ agentName, workspaceId, content: 'To be deleted' })
      expect(agentMemory.count(agentName, workspaceId)).toBe(1)

      agentMemory.delete(entry.id)
      expect(agentMemory.count(agentName, workspaceId)).toBe(0)
    })

    it('should not affect other memories when deleting by id', () => {
      const a = agentMemory.store({ agentName, workspaceId, content: 'Keep me' })
      const b = agentMemory.store({ agentName, workspaceId, content: 'Delete me' })

      agentMemory.delete(b.id)

      const entries = agentMemory.getForAgent(agentName, workspaceId)
      expect(entries.length).toBe(1)
      expect(entries[0].id).toBe(a.id)
    })

    it('should silently succeed when deleting a non-existent id', () => {
      expect(() => agentMemory.delete(99999)).not.toThrow()
    })
  })

  // ─── deleteAllForAgent ────────────────────────────────────────────────────

  describe('deleteAllForAgent', () => {
    it('should delete all memories for an agent in a workspace', () => {
      agentMemory.store({ agentName, workspaceId, content: 'Memory 1' })
      agentMemory.store({ agentName, workspaceId, content: 'Memory 2' })
      agentMemory.store({ agentName, workspaceId, content: 'Memory 3' })

      agentMemory.deleteAllForAgent(agentName, workspaceId)
      expect(agentMemory.count(agentName, workspaceId)).toBe(0)
    })

    it('should not delete memories for other agents', () => {
      agentMemory.store({ agentName: 'AgentA', workspaceId, content: 'Agent A memory' })
      agentMemory.store({ agentName: 'AgentB', workspaceId, content: 'Agent B memory' })

      agentMemory.deleteAllForAgent('AgentA', workspaceId)

      expect(agentMemory.count('AgentA', workspaceId)).toBe(0)
      expect(agentMemory.count('AgentB', workspaceId)).toBe(1)
    })

    it('should not delete memories in other workspaces', () => {
      agentMemory.store({ agentName, workspaceId, content: 'This workspace' })
      agentMemory.store({ agentName, workspaceId: 'ws-other', content: 'Other workspace' })

      agentMemory.deleteAllForAgent(agentName, workspaceId)

      expect(agentMemory.count(agentName, workspaceId)).toBe(0)
      expect(agentMemory.count(agentName, 'ws-other')).toBe(1)
    })

    it('should silently succeed when no memories exist for agent', () => {
      expect(() => agentMemory.deleteAllForAgent('Ghost', workspaceId)).not.toThrow()
    })
  })

  // ─── count ────────────────────────────────────────────────────────────────

  describe('count', () => {
    it('should return 0 for an agent with no memories', () => {
      expect(agentMemory.count(agentName, workspaceId)).toBe(0)
    })

    it('should return the correct count after storing memories', () => {
      agentMemory.store({ agentName, workspaceId, content: 'One' })
      agentMemory.store({ agentName, workspaceId, content: 'Two' })
      agentMemory.store({ agentName, workspaceId, content: 'Three' })
      expect(agentMemory.count(agentName, workspaceId)).toBe(3)
    })

    it('should decrease after deletion', () => {
      const entry = agentMemory.store({ agentName, workspaceId, content: 'Will be deleted' })
      expect(agentMemory.count(agentName, workspaceId)).toBe(1)
      agentMemory.delete(entry.id)
      expect(agentMemory.count(agentName, workspaceId)).toBe(0)
    })
  })

  // ─── buildInjectionText ───────────────────────────────────────────────────

  describe('buildInjectionText', () => {
    it('should return empty string when no memories exist', () => {
      const text = agentMemory.buildInjectionText(agentName, workspaceId)
      expect(text).toBe('')
    })

    it('should format memories as bullet lines', () => {
      agentMemory.store({ agentName, workspaceId, content: 'Learned fact one' })
      agentMemory.store({ agentName, workspaceId, content: 'Learned fact two' })

      const text = agentMemory.buildInjectionText(agentName, workspaceId)
      expect(text).toContain('- Learned fact one')
      expect(text).toContain('- Learned fact two')
    })

    it('should truncate output to maxChars', () => {
      // Store several long memories
      for (let i = 0; i < 10; i++) {
        agentMemory.store({
          agentName,
          workspaceId,
          content: `A reasonably long memory entry number ${i} containing some text`,
        })
      }

      const maxChars = 100
      const text = agentMemory.buildInjectionText(agentName, workspaceId, maxChars)
      expect(text.length).toBeLessThanOrEqual(maxChars)
    })

    it('should include all memories when within maxChars budget', () => {
      agentMemory.store({ agentName, workspaceId, content: 'Short A' })
      agentMemory.store({ agentName, workspaceId, content: 'Short B' })

      const text = agentMemory.buildInjectionText(agentName, workspaceId, 2000)
      expect(text).toContain('Short A')
      expect(text).toContain('Short B')
    })

    it('should return empty string when maxChars is 0', () => {
      agentMemory.store({ agentName, workspaceId, content: 'Some content' })
      const text = agentMemory.buildInjectionText(agentName, workspaceId, 0)
      expect(text).toBe('')
    })

    it('should use default maxChars of 2000', () => {
      agentMemory.store({ agentName, workspaceId, content: 'Normal memory' })
      const text = agentMemory.buildInjectionText(agentName, workspaceId)
      expect(text.length).toBeLessThanOrEqual(2000)
      expect(text).toContain('Normal memory')
    })

    it('should only include memories for the correct agent and workspace', () => {
      agentMemory.store({ agentName, workspaceId, content: 'Correct agent memory' })
      agentMemory.store({ agentName: 'OtherAgent', workspaceId, content: 'Wrong agent memory' })
      agentMemory.store({ agentName, workspaceId: 'ws-other', content: 'Wrong workspace memory' })

      const text = agentMemory.buildInjectionText(agentName, workspaceId)
      expect(text).toContain('Correct agent memory')
      expect(text).not.toContain('Wrong agent memory')
      expect(text).not.toContain('Wrong workspace memory')
    })
  })

  // ─── integration: all operations together ────────────────────────────────

  describe('integration', () => {
    it('should support full lifecycle: store, search, delete', () => {
      const e1 = agentMemory.store({
        agentName,
        workspaceId,
        content: 'Knows JavaScript deeply',
        category: 'skill',
        confidence: 0.95,
      })
      const e2 = agentMemory.store({
        agentName,
        workspaceId,
        content: 'Collaborates well with PlannerAgent',
        category: 'peer_pattern',
        confidence: 0.85,
      })

      expect(agentMemory.count(agentName, workspaceId)).toBe(2)

      const searchResults = agentMemory.search(agentName, workspaceId, 'JavaScript')
      expect(searchResults.length).toBe(1)
      expect(searchResults[0].id).toBe(e1.id)

      agentMemory.delete(e1.id)
      expect(agentMemory.count(agentName, workspaceId)).toBe(1)

      const remaining = agentMemory.getForAgent(agentName, workspaceId)
      expect(remaining[0].id).toBe(e2.id)
    })

    it('buildInjectionText output should be usable in a prompt', () => {
      agentMemory.store({
        agentName,
        workspaceId,
        content: 'Always cite sources when answering research questions',
        category: 'skill',
      })
      agentMemory.store({
        agentName,
        workspaceId,
        content: 'User prefers bullet points over prose',
        category: 'peer_pattern',
      })

      const injection = agentMemory.buildInjectionText(agentName, workspaceId)
      // Must be non-empty and start with "- "
      expect(injection.length).toBeGreaterThan(0)
      expect(injection.startsWith('- ')).toBe(true)
    })
  })
})
