import type { AgentStatus } from "@nexora/shared";

export type StatusChangeListener = (agentName: string, status: AgentStatus) => void;

export class AgentStatusManager {
  private statuses = new Map<string, AgentStatus>();
  private listeners: StatusChangeListener[] = [];

  setStatus(agentName: string, status: AgentStatus): void {
    const prev = this.statuses.get(agentName);
    if (prev === status) return;
    this.statuses.set(agentName, status);
    for (const fn of this.listeners) {
      fn(agentName, status);
    }
  }

  getStatus(agentName: string): AgentStatus {
    return this.statuses.get(agentName) ?? "online";
  }

  getAllStatuses(): Record<string, AgentStatus> {
    return Object.fromEntries(this.statuses);
  }

  onStatusChange(listener: StatusChangeListener): void {
    this.listeners.push(listener);
  }

  initializeAll(agentNames: string[]): void {
    for (const name of agentNames) {
      if (!this.statuses.has(name)) {
        this.statuses.set(name, "online");
      }
    }
  }
}
