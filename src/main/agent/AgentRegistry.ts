import type { AgentConfig } from './types'
import type { BaseAgent } from './BaseAgent'

export interface AgentTemplate {
  name: string
  description: string
  systemPrompt: string
  capabilities: string[]
  llmModel?: string
}

export class AgentRegistry {
  private agents = new Map<string, BaseAgent>()
  private templates = new Map<string, AgentTemplate>()

  register(agent: BaseAgent): void {
    this.agents.set(agent.config.name, agent)
  }

  get(name: string): BaseAgent | undefined {
    return this.agents.get(name)
  }

  getByCapability(capability: string): BaseAgent[] {
    return [...this.agents.values()].filter(
      a => a.config.capabilities.includes(capability)
    )
  }

  getDefault(): BaseAgent | undefined {
    return this.agents.values().next().value
  }

  list(): AgentConfig[] {
    return [...this.agents.values()].map(a => a.config)
  }

  listDescriptions(): string {
    return this.list().map(a =>
      `- ${a.name}: ${a.description} (能力: ${a.capabilities.join(', ')})`
    ).join('\n')
  }

  remove(name: string): void {
    this.agents.delete(name)
  }

  registerTemplate(template: AgentTemplate): void {
    this.templates.set(template.name, template)
  }

  getTemplate(name: string): AgentTemplate | undefined {
    return this.templates.get(name)
  }

  listTemplates(): AgentTemplate[] {
    return [...this.templates.values()]
  }
}
