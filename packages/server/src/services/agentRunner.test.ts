import { describe, expect, it } from "bun:test"
import type { LoadedAgent } from "../agent/loader"
import { buildSystemPrompt, resolveModel } from "./agentRunner"

// ---------------------------------------------------------------------------
// Test helpers
// ---------------------------------------------------------------------------

function makeAgent(overrides?: Partial<LoadedAgent>): LoadedAgent {
  return {
    dirName: "test-agent",
    config: {
      name: "TestAgent",
      description: "A test agent for unit testing",
      skills: [],
      model: "cheap",
    },
    instructions: "",
    memory: "",
    memoryDir: "/agents/test-agent/memory",
    ...overrides,
  }
}

// ---------------------------------------------------------------------------
// buildSystemPrompt
// ---------------------------------------------------------------------------

describe("buildSystemPrompt", () => {
  it("always includes Role section", () => {
    const agent = makeAgent()
    const result = buildSystemPrompt(agent, {})
    expect(result).toContain("## Role")
    expect(result).toContain("A test agent for unit testing")
  })

  it("always includes Output Format section", () => {
    const agent = makeAgent()
    const result = buildSystemPrompt(agent, {})
    expect(result).toContain("## Output Format")
    expect(result).toContain("像同事在群里说话")
    expect(result).toContain("代码标注 `file:line`")
  })

  it("includes Instructions section when AGENT.md has content", () => {
    const agent = makeAgent({ instructions: "Follow these steps carefully." })
    const result = buildSystemPrompt(agent, {})
    expect(result).toContain("## Instructions")
    expect(result).toContain("Follow these steps carefully.")
  })

  it("omits Instructions section when AGENT.md is empty", () => {
    const agent = makeAgent({ instructions: "" })
    const result = buildSystemPrompt(agent, {})
    expect(result).not.toContain("## Instructions")
  })

  it("includes Memory section with file path when memory has content", () => {
    const agent = makeAgent({ memory: "Remembered fact: bun is fast." })
    const result = buildSystemPrompt(agent, {})
    expect(result).toContain("## Memory")
    expect(result).toContain("File: /agents/test-agent/memory/MEMORY.md")
    expect(result).toContain("Remembered fact: bun is fast.")
  })

  it("shows empty hint when memory is empty", () => {
    const agent = makeAgent({ memory: "" })
    const result = buildSystemPrompt(agent, {})
    expect(result).toContain("## Memory")
    expect(result).toContain("use memory tool to save learnings")
  })

  it("includes Current Task section with title and description", () => {
    const agent = makeAgent()
    const result = buildSystemPrompt(agent, {
      taskTitle: "Fix the bug",
      taskDescription: "The login form crashes on submit.",
    })
    expect(result).toContain("## Current Task")
    expect(result).toContain("**Fix the bug**")
    expect(result).toContain("The login form crashes on submit.")
  })

  it("includes acceptance criteria when provided", () => {
    const agent = makeAgent()
    const result = buildSystemPrompt(agent, {
      taskTitle: "Add feature",
      acceptanceCriteria: ["Tests pass", "No regressions"],
    })
    expect(result).toContain("Acceptance Criteria")
    expect(result).toContain("- Tests pass")
    expect(result).toContain("- No regressions")
  })

  it("omits acceptance criteria when empty array", () => {
    const agent = makeAgent()
    const result = buildSystemPrompt(agent, {
      taskTitle: "Some task",
      acceptanceCriteria: [],
    })
    expect(result).not.toContain("Acceptance Criteria")
  })

  it("omits Current Task section when no taskTitle", () => {
    const agent = makeAgent()
    const result = buildSystemPrompt(agent, {
      taskDescription: "orphan description",
    })
    expect(result).not.toContain("## Current Task")
  })

  it("includes Handoff Context when provided", () => {
    const agent = makeAgent()
    const result = buildSystemPrompt(agent, {
      handoffSummary: "Previous agent completed step 1.",
    })
    expect(result).toContain("## Handoff Context")
    expect(result).toContain("Previous agent completed step 1.")
  })

  it("omits Handoff Context when not provided", () => {
    const agent = makeAgent()
    const result = buildSystemPrompt(agent, {})
    expect(result).not.toContain("## Handoff Context")
  })

  it("includes Session Tasks when todoBlock is provided", () => {
    const agent = makeAgent()
    const result = buildSystemPrompt(agent, {
      todoBlock: "○ [1] First task\n▶ [2] Working on this",
    })
    expect(result).toContain("## Session Tasks")
    expect(result).toContain("○ [1] First task")
    expect(result).toContain("▶ [2] Working on this")
  })

  it("omits Session Tasks when todoBlock is empty", () => {
    const agent = makeAgent()
    const result = buildSystemPrompt(agent, { todoBlock: "" })
    expect(result).not.toContain("## Session Tasks")
  })

  it("trims whitespace before checking if instructions/memory are empty", () => {
    const agent = makeAgent({ instructions: "   \n  ", memory: "\t" })
    const result = buildSystemPrompt(agent, {})
    expect(result).not.toContain("## Instructions")
    expect(result).toContain("## Memory")
    expect(result).toContain("use memory tool to save learnings")
  })
})

// ---------------------------------------------------------------------------
// resolveModel
// ---------------------------------------------------------------------------

describe("resolveModel", () => {
  const config = {
    cheap: "claude-haiku-4-5",
    standard: "claude-sonnet-4-5",
    expensive: "claude-opus-4-5",
  }

  it("returns cheap model ID for 'cheap' tier", () => {
    expect(resolveModel("cheap", config)).toBe("claude-haiku-4-5")
  })

  it("returns standard model ID for 'standard' tier", () => {
    expect(resolveModel("standard", config)).toBe("claude-sonnet-4-5")
  })

  it("returns expensive model ID for 'expensive' tier", () => {
    expect(resolveModel("expensive", config)).toBe("claude-opus-4-5")
  })
})
