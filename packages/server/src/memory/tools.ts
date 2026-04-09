import Anthropic from "@anthropic-ai/sdk"
import type { MemoryStore, MemoryResult } from "./store.js"

// ---------------------------------------------------------------------------
// Tool Definitions
// ---------------------------------------------------------------------------

export const MEMORY_TOOLS: Anthropic.Tool[] = [
  {
    name: "memory",
    description: `Save durable information to persistent memory that survives across sessions.
Memory is injected into future turns, so keep it compact and focused on facts that will still matter later.

WHEN TO SAVE (do this proactively, don't wait to be asked):
- User corrects you or says 'remember this' / 'don't do that again'
- User shares a preference, habit, or personal detail (name, role, timezone, coding style)
- You discover something about the environment (OS, installed tools, project structure)
- You learn a convention, API quirk, or workflow specific to this user's setup

PRIORITY: User preferences and corrections > environment facts > procedural knowledge.
The most valuable memory prevents the user from having to repeat themselves.

TWO TARGETS:
- 'user': who the user is — name, role, preferences, communication style, pet peeves
- 'memory': your notes — environment facts, project conventions, tool quirks, lessons learned

ACTIONS:
- add: new entry
- replace: update existing entry (old_text identifies it via substring match)
- remove: delete entry (old_text identifies it via substring match)

SKIP: trivial/obvious info, things easily re-discovered, raw data dumps, and temporary task state.`,
    input_schema: {
      type: "object" as const,
      properties: {
        action: {
          type: "string",
          enum: ["add", "replace", "remove"],
          description: "The action to perform.",
        },
        target: {
          type: "string",
          enum: ["memory", "user"],
          description: "Which memory store: 'memory' for personal notes, 'user' for user profile.",
        },
        content: {
          type: "string",
          description: "The entry content. Required for 'add' and 'replace'.",
        },
        old_text: {
          type: "string",
          description: "Short unique substring identifying the entry to replace or remove.",
        },
      },
      required: ["action", "target"],
    },
  },
]

// ---------------------------------------------------------------------------
// Tool Execution
// ---------------------------------------------------------------------------

export async function executeMemoryTool(
  input: Record<string, unknown>,
  store: MemoryStore | null,
): Promise<string> {
  if (!store) {
    return JSON.stringify({
      success: false,
      error: "Memory is not available. It may be disabled in config or this environment.",
    })
  }

  const action = input.action as string
  const target = input.target as "memory" | "user"
  const content = input.content as string | undefined
  const oldText = input.old_text as string | undefined

  if (target !== "memory" && target !== "user") {
    return JSON.stringify({
      success: false,
      error: `Invalid target '${target}'. Use 'memory' or 'user'.`,
    })
  }

  let result: MemoryResult

  switch (action) {
    case "add":
      if (!content) {
        return JSON.stringify({
          success: false,
          error: "Content is required for 'add' action.",
        })
      }
      result = await store.add(target, content)
      break

    case "replace":
      if (!oldText) {
        return JSON.stringify({
          success: false,
          error: "old_text is required for 'replace' action.",
        })
      }
      if (!content) {
        return JSON.stringify({
          success: false,
          error: "content is required for 'replace' action.",
        })
      }
      result = await store.replace(target, oldText, content)
      break

    case "remove":
      if (!oldText) {
        return JSON.stringify({
          success: false,
          error: "old_text is required for 'remove' action.",
        })
      }
      result = await store.remove(target, oldText)
      break

    default:
      return JSON.stringify({
        success: false,
        error: `Unknown action '${action}'. Use: add, replace, remove`,
      })
  }

  return JSON.stringify(result)
}
