import { BaseAgent } from './BaseAgent'
import type { AgentConfig, AgentContext } from './types'
import type { AgentBus } from './AgentBus'

export interface WorkerAgentOptions {
  managerName: string
  allowedTools: string[]
}

export class WorkerAgent extends BaseAgent {
  public readonly managerName: string
  public readonly allowedTools: string[]
  public readonly layer = 'worker' as const

  constructor(config: AgentConfig, bus: AgentBus, options: WorkerAgentOptions) {
    super(config, bus)
    this.managerName = options.managerName
    this.allowedTools = options.allowedTools
  }

  // Override resolveTools to filter by allowedTools
  // ToolDefinition structure is { type: 'function', function: { name, ... } }
  // so we filter by t.function.name
  protected resolveTools(context: AgentContext) {
    const allTools = super.resolveTools(context)
    return allTools.filter(t => this.allowedTools.includes(t.function.name))
  }
}
