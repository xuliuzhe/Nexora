// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

const MAX_DEPTH = 5
const CYCLE_WINDOW = 3

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

interface HandoffRecord {
  from: string
  to: string
}

export interface HandoffMemberInfo {
  name: string
  skills: string[]
}

// ---------------------------------------------------------------------------
// HandoffTracker
// ---------------------------------------------------------------------------

/**
 * Tracks agent handoff chains per channel to prevent infinite loops.
 * - MAX_DEPTH = 5: stops if total handoff count reaches 5
 * - CYCLE_WINDOW = 3: stops if target appeared as `to` in the last 3 records
 */
export class HandoffTracker {
  private readonly history = new Map<string, HandoffRecord[]>()

  private getHistory(channelId: string): HandoffRecord[] {
    const existing = this.history.get(channelId)
    if (existing) return existing
    const records: HandoffRecord[] = []
    this.history.set(channelId, records)
    return records
  }

  /** Returns true if the handoff is allowed (no depth/cycle violation). */
  canHandoff(channelId: string, target: string): boolean {
    const records = this.getHistory(channelId)

    // Depth check
    if (records.length >= MAX_DEPTH) return false

    // Cycle check: target appeared as `to` in the last CYCLE_WINDOW records
    const window = records.slice(-CYCLE_WINDOW)
    const hasCycle = window.some((r) => r.to === target)
    if (hasCycle) return false

    return true
  }

  /** Records a completed handoff from one agent to another. */
  record(channelId: string, from: string, to: string): void {
    const records = this.getHistory(channelId)
    records.push({ from, to })
  }

  /** Clears the handoff history for a channel (e.g., task completed). */
  reset(channelId: string): void {
    this.history.delete(channelId)
  }
}

// ---------------------------------------------------------------------------
// buildHandoffPrompt
// ---------------------------------------------------------------------------

/**
 * Builds a prompt asking the LLM to decide which agent to hand off to next.
 */
export function buildHandoffPrompt(input: {
  completedWork: string
  members: HandoffMemberInfo[]
}): string {
  const memberList = input.members
    .map((m) => `- ${m.name}: ${m.skills.join(", ")}`)
    .join("\n")

  return [
    "You have completed some work and need to hand off to the next agent.",
    "",
    "Completed work summary:",
    input.completedWork,
    "",
    "Available agents:",
    memberList,
    "",
    "Which agent should handle the next step? Reply with ONLY the agent name.",
  ].join("\n")
}
