import { describe, expect, it } from "bun:test"
import type { TaskStatus } from "@nexora/shared"
import { shouldEscalate, validateTransition } from "./taskStateMachine"

// ---------------------------------------------------------------------------
// validateTransition — valid paths
// ---------------------------------------------------------------------------

describe("validateTransition - valid transitions", () => {
  const validCases: [TaskStatus, TaskStatus][] = [
    ["todo", "executing"],
    ["executing", "done"],
    ["executing", "verifying"],
    ["executing", "blocked"],
    ["verifying", "done"],
    ["verifying", "fixing"],
    ["verifying", "blocked"],
    ["verifying", "escalated"],
    ["fixing", "verifying"],
    ["fixing", "blocked"],
    ["blocked", "executing"],
    ["blocked", "verifying"],
    ["blocked", "fixing"],
    ["escalated", "todo"],
  ]

  for (const [from, to] of validCases) {
    it(`allows ${from} → ${to}`, () => {
      expect(validateTransition(from, to)).toBe(true)
    })
  }
})

// ---------------------------------------------------------------------------
// validateTransition — invalid paths
// ---------------------------------------------------------------------------

describe("validateTransition - invalid transitions", () => {
  const invalidCases: [TaskStatus, TaskStatus][] = [
    ["todo", "done"],
    ["todo", "verifying"],
    ["todo", "blocked"],
    ["todo", "escalated"],
    ["done", "executing"],
    ["done", "todo"],
    ["done", "verifying"],
    ["executing", "todo"],
    ["executing", "escalated"],
    ["verifying", "todo"],
    ["verifying", "executing"],
    ["fixing", "todo"],
    ["fixing", "done"],
    ["fixing", "executing"],
    ["fixing", "escalated"],
    ["blocked", "todo"],
    ["blocked", "done"],
    ["blocked", "escalated"],
    ["escalated", "done"],
    ["escalated", "executing"],
    ["escalated", "verifying"],
  ]

  for (const [from, to] of invalidCases) {
    it(`blocks ${from} → ${to}`, () => {
      expect(validateTransition(from, to)).toBe(false)
    })
  }
})

// ---------------------------------------------------------------------------
// shouldEscalate
// ---------------------------------------------------------------------------

describe("shouldEscalate", () => {
  it("returns false when verifyCount < maxAttempts", () => {
    expect(shouldEscalate(1, 3)).toBe(false)
    expect(shouldEscalate(2, 3)).toBe(false)
  })

  it("returns true when verifyCount equals maxAttempts", () => {
    expect(shouldEscalate(3, 3)).toBe(true)
  })

  it("returns true when verifyCount exceeds maxAttempts", () => {
    expect(shouldEscalate(5, 3)).toBe(true)
  })

  it("returns true immediately at count=1 if maxAttempts=1", () => {
    expect(shouldEscalate(1, 1)).toBe(true)
  })

  it("returns false at count=0 regardless of maxAttempts", () => {
    expect(shouldEscalate(0, 1)).toBe(false)
    expect(shouldEscalate(0, 3)).toBe(false)
  })
})
