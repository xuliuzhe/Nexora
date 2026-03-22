import { describe, it, expect } from 'vitest'
import { ToolRegistry } from '../../../src/main/tool/ToolRegistry'
import type { ToolExecutor } from '../../../src/main/tool/types'

function makeMockTool(name: string): ToolExecutor {
  return {
    definition: {
      type: 'function',
      function: { name, description: `Mock ${name}`, parameters: { type: 'object', properties: {} } }
    },
    execute: async () => ({ success: true, output: `${name} executed` })
  }
}

describe('ToolRegistry', () => {
  it('should register and retrieve a tool', () => {
    const registry = new ToolRegistry()
    const tool = makeMockTool('test_tool')
    registry.register(tool)
    expect(registry.get('test_tool')).toBe(tool)
  })

  it('should return undefined for unknown tool', () => {
    const registry = new ToolRegistry()
    expect(registry.get('nonexistent')).toBeUndefined()
  })

  it('should list all registered tool names', () => {
    const registry = new ToolRegistry()
    registry.register(makeMockTool('alpha'))
    registry.register(makeMockTool('beta'))
    expect(registry.list()).toEqual(['alpha', 'beta'])
  })

  it('should return all definitions when no filter', () => {
    const registry = new ToolRegistry()
    registry.register(makeMockTool('a'))
    registry.register(makeMockTool('b'))
    const defs = registry.getDefinitions()
    expect(defs).toHaveLength(2)
    expect(defs[0].function.name).toBe('a')
    expect(defs[1].function.name).toBe('b')
  })

  it('should filter definitions by names', () => {
    const registry = new ToolRegistry()
    registry.register(makeMockTool('a'))
    registry.register(makeMockTool('b'))
    registry.register(makeMockTool('c'))
    const defs = registry.getDefinitions(['a', 'c'])
    expect(defs).toHaveLength(2)
    expect(defs.map(d => d.function.name)).toEqual(['a', 'c'])
  })

  it('should skip unknown names in filter without error', () => {
    const registry = new ToolRegistry()
    registry.register(makeMockTool('a'))
    const defs = registry.getDefinitions(['a', 'missing'])
    expect(defs).toHaveLength(1)
  })
})
