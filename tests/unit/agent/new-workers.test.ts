import { describe, it, expect, vi } from 'vitest'
import { AgentBus } from '../../../src/main/agent/AgentBus'
import { TestAgent } from '../../../src/main/agent/builtin/workers/TestAgent'
import { DesignAgent } from '../../../src/main/agent/builtin/workers/DesignAgent'
import { ETLAgent } from '../../../src/main/agent/builtin/workers/ETLAgent'
import { VizAgent } from '../../../src/main/agent/builtin/workers/VizAgent'

const mockLLMClient = {
  provider: 'test' as const,
  chat: vi.fn().mockResolvedValue({
    content: 'agent response',
    model: 'test',
    usage: { promptTokens: 10, completionTokens: 5 },
    finishReason: 'stop'
  }),
  chatStream: vi.fn()
}

const baseContext = {
  userId: 'u1',
  conversationId: 'c1',
  llmClient: mockLLMClient,
  memories: []
}

describe('New Worker Agents', () => {
  describe('TestAgent', () => {
    it('should have correct config', () => {
      const bus = new AgentBus()
      const agent = new TestAgent(bus)
      expect(agent.config.name).toBe('test_agent')
      expect(agent.config.capabilities).toContain('testing')
      expect(agent.config.capabilities).toContain('qa')
      expect(agent.managerName).toBe('dev_mgr')
      expect(agent.allowedTools).toContain('run_command')
      expect(agent.allowedTools).toContain('file_operation')
      bus.dispose()
    })

    it('should execute and return result', async () => {
      const bus = new AgentBus()
      const agent = new TestAgent(bus)
      const result = await agent.execute(
        { id: 't1', type: 'testing', description: 'run tests', input: {}, priority: 5 },
        baseContext
      )
      expect(result.status).toBe('completed')
      expect(result.agentName).toBe('test_agent')
      bus.dispose()
    })
  })

  describe('DesignAgent', () => {
    it('should have correct config', () => {
      const bus = new AgentBus()
      const agent = new DesignAgent(bus)
      expect(agent.config.name).toBe('design_agent')
      expect(agent.config.capabilities).toContain('design')
      expect(agent.config.capabilities).toContain('layout')
      expect(agent.managerName).toBe('content_mgr')
      expect(agent.allowedTools).toContain('file_operation')
      expect(agent.allowedTools).toContain('http_request')
      bus.dispose()
    })

    it('should execute and return result', async () => {
      const bus = new AgentBus()
      const agent = new DesignAgent(bus)
      const result = await agent.execute(
        { id: 't2', type: 'design', description: 'create layout', input: {}, priority: 5 },
        baseContext
      )
      expect(result.status).toBe('completed')
      expect(result.agentName).toBe('design_agent')
      bus.dispose()
    })
  })

  describe('ETLAgent', () => {
    it('should have correct config', () => {
      const bus = new AgentBus()
      const agent = new ETLAgent(bus)
      expect(agent.config.name).toBe('etl_agent')
      expect(agent.config.capabilities).toContain('etl')
      expect(agent.config.capabilities).toContain('data-processing')
      expect(agent.managerName).toBe('data_mgr')
      expect(agent.allowedTools).toContain('run_command')
      expect(agent.allowedTools).toContain('file_operation')
      bus.dispose()
    })

    it('should execute and return result', async () => {
      const bus = new AgentBus()
      const agent = new ETLAgent(bus)
      const result = await agent.execute(
        { id: 't3', type: 'etl', description: 'process data', input: {}, priority: 5 },
        baseContext
      )
      expect(result.status).toBe('completed')
      expect(result.agentName).toBe('etl_agent')
      bus.dispose()
    })
  })

  describe('VizAgent', () => {
    it('should have correct config', () => {
      const bus = new AgentBus()
      const agent = new VizAgent(bus)
      expect(agent.config.name).toBe('viz_agent')
      expect(agent.config.capabilities).toContain('visualization')
      expect(agent.config.capabilities).toContain('charting')
      expect(agent.managerName).toBe('data_mgr')
      expect(agent.allowedTools).toContain('run_command')
      expect(agent.allowedTools).toContain('file_operation')
      bus.dispose()
    })

    it('should execute and return result', async () => {
      const bus = new AgentBus()
      const agent = new VizAgent(bus)
      const result = await agent.execute(
        { id: 't4', type: 'visualization', description: 'generate chart', input: {}, priority: 5 },
        baseContext
      )
      expect(result.status).toBe('completed')
      expect(result.agentName).toBe('viz_agent')
      bus.dispose()
    })
  })
})
