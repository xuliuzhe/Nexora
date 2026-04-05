// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface MemberStatus {
  name: string
  status: "idle" | "busy"
}

export interface DispatchInput {
  content: string
  mentions: string[]
  threadAgent: string | undefined
  members: MemberStatus[]
}

export type DispatchRule = "mention" | "thread" | "infer" | "no_members" | "not_member"

export interface DispatchResult {
  target: string | null
  rule: DispatchRule
}

// ---------------------------------------------------------------------------
// dispatchMessage
// ---------------------------------------------------------------------------

/**
 * Routes a message to the appropriate agent target using priority rules:
 * 1. First mention is a known member → rule="mention"
 * 2. First mention is NOT a known member → rule="not_member"
 * 3. Thread is active → rule="thread"
 * 4. No members available → rule="no_members"
 * 5. Otherwise → rule="infer" (needs LLM to decide)
 */
export function dispatchMessage(input: DispatchInput): DispatchResult {
  const { mentions, threadAgent, members } = input
  const memberNames = new Set(members.map((m) => m.name))

  // Rule 1 & 2: mention present
  if (mentions.length > 0) {
    const first = mentions[0]
    if (memberNames.has(first)) {
      return { target: first, rule: "mention" }
    }
    return { target: null, rule: "not_member" }
  }

  // Rule 3: active thread
  if (threadAgent !== undefined) {
    return { target: threadAgent, rule: "thread" }
  }

  // Rule 4: no members
  if (members.length === 0) {
    return { target: null, rule: "no_members" }
  }

  // Rule 5: needs LLM inference
  return { target: null, rule: "infer" }
}

// ---------------------------------------------------------------------------
// buildDispatchPrompt
// ---------------------------------------------------------------------------

/**
 * Builds a prompt for a cheap LLM model to infer the best dispatch target
 * from a list of available members.
 */
export function buildDispatchPrompt(message: string, members: MemberStatus[]): string {
  const memberList = members
    .map((m) => `- ${m.name} (${m.status})`)
    .join("\n")

  return [
    "You are a message router. Choose which agent should handle the following message.",
    "",
    "Available agents:",
    memberList,
    "",
    `Message: "${message}"`,
    "",
    "Reply with ONLY the agent name. No explanation.",
  ].join("\n")
}
