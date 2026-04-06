import type { TaskStatus } from "@nexora/shared"

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export type TaskTransition = [from: TaskStatus, to: TaskStatus]

// ---------------------------------------------------------------------------
// Valid transitions table
// ---------------------------------------------------------------------------

/**
 * Exhaustive list of allowed state transitions in the task lifecycle.
 *
 * todo       → executing
 * executing  → done, verifying, blocked
 * verifying  → done, fixing, blocked, escalated
 * fixing     → verifying, blocked
 * blocked    → executing, verifying, fixing   (return to previous)
 * escalated  → todo
 */
const VALID_TRANSITIONS: ReadonlySet<string> = new Set<string>([
  "todo→executing",
  "executing→done",
  "executing→verifying",
  "executing→blocked",
  "verifying→done",
  "verifying→fixing",
  "verifying→blocked",
  "verifying→escalated",
  "fixing→verifying",
  "fixing→blocked",
  "blocked→executing",
  "blocked→verifying",
  "blocked→fixing",
  "escalated→todo",
])

// ---------------------------------------------------------------------------
// validateTransition
// ---------------------------------------------------------------------------

/**
 * Returns true if the transition from `from` to `to` is valid.
 */
export function validateTransition(from: TaskStatus, to: TaskStatus): boolean {
  return VALID_TRANSITIONS.has(`${from}→${to}`)
}

// ---------------------------------------------------------------------------
// shouldEscalate
// ---------------------------------------------------------------------------

/**
 * Returns true when the verify count has reached or exceeded the max attempts,
 * signalling that the task should be escalated to a human.
 */
export function shouldEscalate(verifyCount: number, maxAttempts: number): boolean {
  return verifyCount >= maxAttempts
}
