import { describe, it, expect } from 'vitest'
import { AgentRegistry } from '../../../src/main/agent/AgentRegistry'
import { AgentBus } from '../../../src/main/agent/AgentBus'
import { CodingAgent } from '../../../src/main/agent/builtin/CodingAgent'
import { ResearchAgent } from '../../../src/main/agent/builtin/ResearchAgent'
import { BUILTIN_TEMPLATES } from '../../../src/main/agent/templates/builtinTemplates'

describe('AgentRegistry', () => {
  it('should register and retrieve agents', () => {
    const bus = new AgentBus()
    const registry = new AgentRegistry()
    const agent = new CodingAgent(bus)
    registry.register(agent)
    expect(registry.get('coding')).toBe(agent)
    bus.dispose()
  })

  it('should find agents by capability', () => {
    const bus = new AgentBus()
    const registry = new AgentRegistry()
    registry.register(new CodingAgent(bus))
    registry.register(new ResearchAgent(bus))

    const coders = registry.getByCapability('coding')
    expect(coders).toHaveLength(1)
    expect(coders[0].config.name).toBe('coding')
    bus.dispose()
  })

  it('should list all agents with descriptions', () => {
    const bus = new AgentBus()
    const registry = new AgentRegistry()
    registry.register(new CodingAgent(bus))
    const desc = registry.listDescriptions()
    expect(desc).toContain('coding')
    expect(desc).toContain('编写、修改、审查代码')
    bus.dispose()
  })

  it('should manage templates', () => {
    const registry = new AgentRegistry()
    for (const t of BUILTIN_TEMPLATES) {
      registry.registerTemplate(t)
    }
    expect(registry.listTemplates()).toHaveLength(3)
    expect(registry.getTemplate('翻译助手')).toBeDefined()
    expect(registry.getTemplate('nonexistent')).toBeUndefined()
  })

  it('should list all agent configs', () => {
    const bus = new AgentBus()
    const registry = new AgentRegistry()
    registry.register(new CodingAgent(bus))
    registry.register(new ResearchAgent(bus))
    const configs = registry.list()
    expect(configs).toHaveLength(2)
    expect(configs.map(c => c.name)).toContain('coding')
    expect(configs.map(c => c.name)).toContain('research')
    bus.dispose()
  })

  it('should remove agents', () => {
    const bus = new AgentBus()
    const registry = new AgentRegistry()
    registry.register(new CodingAgent(bus))
    registry.remove('coding')
    expect(registry.get('coding')).toBeUndefined()
    bus.dispose()
  })

  it('should return default agent', () => {
    const bus = new AgentBus()
    const registry = new AgentRegistry()
    expect(registry.getDefault()).toBeUndefined()
    registry.register(new CodingAgent(bus))
    expect(registry.getDefault()?.config.name).toBe('coding')
    bus.dispose()
  })
})
