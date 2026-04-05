import { describe, expect, it } from "bun:test"
import { HandoffTracker, buildHandoffPrompt } from "./handoff"

// ---------------------------------------------------------------------------
// HandoffTracker
// ---------------------------------------------------------------------------

describe("HandoffTracker.canHandoff", () => {
  it("allows handoff when history is empty", () => {
    const tracker = new HandoffTracker()
    expect(tracker.canHandoff("ch-1", "agent-a")).toBe(true)
  })

  it("blocks handoff at MAX_DEPTH (5 records)", () => {
    const tracker = new HandoffTracker()
    // Record 5 handoffs to reach the limit
    tracker.record("ch-1", "user", "agent-a")
    tracker.record("ch-1", "agent-a", "agent-b")
    tracker.record("ch-1", "agent-b", "agent-c")
    tracker.record("ch-1", "agent-c", "agent-d")
    tracker.record("ch-1", "agent-d", "agent-e")

    // At depth 5, any further handoff should be blocked
    expect(tracker.canHandoff("ch-1", "agent-f")).toBe(false)
  })

  it("allows handoff just before MAX_DEPTH (4 records)", () => {
    const tracker = new HandoffTracker()
    tracker.record("ch-1", "user", "agent-a")
    tracker.record("ch-1", "agent-a", "agent-b")
    tracker.record("ch-1", "agent-b", "agent-c")
    tracker.record("ch-1", "agent-c", "agent-d")
    // 4 records, 5th should still be allowed
    expect(tracker.canHandoff("ch-1", "agent-e")).toBe(true)
  })

  it("blocks cycle: target appeared in last 3 records", () => {
    const tracker = new HandoffTracker()
    tracker.record("ch-1", "user", "agent-a")
    tracker.record("ch-1", "agent-a", "agent-b")
    tracker.record("ch-1", "agent-b", "agent-c")
    // agent-a appeared as `to` in record 0, which is within the last 3
    expect(tracker.canHandoff("ch-1", "agent-a")).toBe(false)
  })

  it("allows target that appeared only outside cycle window", () => {
    const tracker = new HandoffTracker()
    tracker.record("ch-1", "user", "agent-a")      // record 0
    tracker.record("ch-1", "agent-a", "agent-b")   // record 1
    tracker.record("ch-1", "agent-b", "agent-c")   // record 2
    tracker.record("ch-1", "agent-c", "agent-d")   // record 3
    // Last 3 records are indices 1,2,3 → to: agent-b, agent-c, agent-d
    // agent-a only appears in record 0, outside the window → allowed
    expect(tracker.canHandoff("ch-1", "agent-a")).toBe(true)
  })

  it("tracks separate history per channel", () => {
    const tracker = new HandoffTracker()
    // Fill ch-1 to max depth
    for (let i = 0; i < 5; i++) {
      tracker.record("ch-1", `from-${i}`, `to-${i}`)
    }
    // ch-2 should be unaffected
    expect(tracker.canHandoff("ch-2", "agent-x")).toBe(true)
    // ch-1 is at max depth
    expect(tracker.canHandoff("ch-1", "agent-x")).toBe(false)
  })
})

describe("HandoffTracker.reset", () => {
  it("clears history so depth check passes again", () => {
    const tracker = new HandoffTracker()
    for (let i = 0; i < 5; i++) {
      tracker.record("ch-1", `from-${i}`, `to-${i}`)
    }
    expect(tracker.canHandoff("ch-1", "agent-new")).toBe(false)

    tracker.reset("ch-1")
    expect(tracker.canHandoff("ch-1", "agent-new")).toBe(true)
  })

  it("does not affect other channels when reset", () => {
    const tracker = new HandoffTracker()
    for (let i = 0; i < 5; i++) {
      tracker.record("ch-1", `from-${i}`, `to-${i}`)
      tracker.record("ch-2", `from-${i}`, `to-${i}`)
    }
    tracker.reset("ch-1")
    // ch-1 reset, ch-2 still blocked
    expect(tracker.canHandoff("ch-1", "agent-new")).toBe(true)
    expect(tracker.canHandoff("ch-2", "agent-new")).toBe(false)
  })
})

// ---------------------------------------------------------------------------
// buildHandoffPrompt
// ---------------------------------------------------------------------------

describe("buildHandoffPrompt", () => {
  it("includes the completed work summary", () => {
    const prompt = buildHandoffPrompt({
      completedWork: "Analyzed the data and found 3 issues.",
      members: [{ name: "fixer", skills: ["debugging"] }],
    })
    expect(prompt).toContain("Analyzed the data and found 3 issues.")
  })

  it("lists member names and skills", () => {
    const prompt = buildHandoffPrompt({
      completedWork: "Done.",
      members: [
        { name: "agent-coder", skills: ["typescript", "testing"] },
        { name: "agent-reviewer", skills: ["code review"] },
      ],
    })
    expect(prompt).toContain("agent-coder")
    expect(prompt).toContain("typescript")
    expect(prompt).toContain("agent-reviewer")
    expect(prompt).toContain("code review")
  })

  it("instructs to reply with only the agent name", () => {
    const prompt = buildHandoffPrompt({
      completedWork: "x",
      members: [{ name: "a", skills: [] }],
    })
    expect(prompt.toLowerCase()).toContain("only the agent name")
  })
})
