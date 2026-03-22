import type { ToolDefinition } from '../llm/types'
import type { ToolExecutor } from './types'

export class ToolRegistry {
  private tools = new Map<string, ToolExecutor>()

  register(executor: ToolExecutor): void {
    this.tools.set(executor.definition.function.name, executor)
  }

  get(name: string): ToolExecutor | undefined {
    return this.tools.get(name)
  }

  getDefinitions(names?: string[]): ToolDefinition[] {
    if (!names) {
      return Array.from(this.tools.values()).map(t => t.definition)
    }
    const defs: ToolDefinition[] = []
    for (const name of names) {
      const tool = this.tools.get(name)
      if (tool) defs.push(tool.definition)
    }
    return defs
  }

  list(): string[] {
    return Array.from(this.tools.keys())
  }
}
