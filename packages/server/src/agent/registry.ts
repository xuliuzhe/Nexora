import type { AgentConfig } from "@nexora/shared";

export class AgentRegistry {
  private agents = new Map<string, AgentConfig>();

  register(config: AgentConfig) {
    this.agents.set(config.name, config);
  }

  get(name: string): AgentConfig | undefined {
    return this.agents.get(name);
  }

  list(): AgentConfig[] {
    return Array.from(this.agents.values());
  }

  has(name: string): boolean {
    return this.agents.has(name);
  }

  remove(name: string): boolean {
    return this.agents.delete(name);
  }
}
