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
  targets: string[]
  rule: DispatchRule
}

// ---------------------------------------------------------------------------
// dispatchMessage
// ---------------------------------------------------------------------------

/**
 * Routes a message to the appropriate agent target(s) using priority rules:
 * 1. Mentions that are known members → rule="mention" (all valid mentions)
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
    const valid = mentions.filter((m) => memberNames.has(m))
    if (valid.length > 0) {
      return { targets: valid, rule: "mention" }
    }
    return { targets: [], rule: "not_member" }
  }

  // Rule 3: active thread
  if (threadAgent !== undefined) {
    return { targets: [threadAgent], rule: "thread" }
  }

  // Rule 4: no members
  if (members.length === 0) {
    return { targets: [], rule: "no_members" }
  }

  // Rule 5: needs LLM inference
  return { targets: [], rule: "infer" }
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
