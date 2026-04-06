import { describe, expect, it } from "bun:test"
import type { MemberStatus } from "./dispatcher"
import { buildDispatchPrompt, dispatchMessage } from "./dispatcher"

// ---------------------------------------------------------------------------
// Test helpers
// ---------------------------------------------------------------------------

const idleMembers: MemberStatus[] = [
  { name: "agent-alice", status: "idle" },
  { name: "agent-bob", status: "busy" },
]

// ---------------------------------------------------------------------------
// dispatchMessage — Rule 1: mention is a known member
// ---------------------------------------------------------------------------

describe("dispatchMessage - rule: mention", () => {
  it("returns single target when one mention is a member", () => {
    const result = dispatchMessage({
      content: "hey @agent-alice can you help?",
      mentions: ["agent-alice"],
      threadAgent: undefined,
      members: idleMembers,
    })
    expect(result.targets).toEqual(["agent-alice"])
    expect(result.rule).toBe("mention")
  })

  it("returns all valid mentions as targets", () => {
    const result = dispatchMessage({
      content: "msg",
      mentions: ["agent-alice", "agent-bob"],
      threadAgent: undefined,
      members: idleMembers,
    })
    expect(result.targets).toEqual(["agent-alice", "agent-bob"])
    expect(result.rule).toBe("mention")
  })

  it("filters out non-member mentions", () => {
    const result = dispatchMessage({
      content: "msg",
      mentions: ["agent-alice", "agent-unknown"],
      threadAgent: undefined,
      members: idleMembers,
    })
    expect(result.targets).toEqual(["agent-alice"])
    expect(result.rule).toBe("mention")
  })
})

// ---------------------------------------------------------------------------
// dispatchMessage — Rule 2: mention is NOT a known member
// ---------------------------------------------------------------------------

describe("dispatchMessage - rule: not_member", () => {
  it("returns empty targets when all mentions are unknown", () => {
    const result = dispatchMessage({
      content: "msg",
      mentions: ["agent-unknown"],
      threadAgent: undefined,
      members: idleMembers,
    })
    expect(result.targets).toEqual([])
    expect(result.rule).toBe("not_member")
  })
})

// ---------------------------------------------------------------------------
// dispatchMessage — Rule 3: thread is active
// ---------------------------------------------------------------------------

describe("dispatchMessage - rule: thread", () => {
  it("routes to threadAgent when no mentions", () => {
    const result = dispatchMessage({
      content: "follow up",
      mentions: [],
      threadAgent: "agent-bob",
      members: idleMembers,
    })
    expect(result.targets).toEqual(["agent-bob"])
    expect(result.rule).toBe("thread")
  })
})

// ---------------------------------------------------------------------------
// dispatchMessage — Rule 4: no members
// ---------------------------------------------------------------------------

describe("dispatchMessage - rule: no_members", () => {
  it("returns empty targets when members list is empty", () => {
    const result = dispatchMessage({
      content: "hello",
      mentions: [],
      threadAgent: undefined,
      members: [],
    })
    expect(result.targets).toEqual([])
    expect(result.rule).toBe("no_members")
  })
})

// ---------------------------------------------------------------------------
// dispatchMessage — Rule 5: infer
// ---------------------------------------------------------------------------

describe("dispatchMessage - rule: infer", () => {
  it("returns empty targets when no special conditions match", () => {
    const result = dispatchMessage({
      content: "I need some help",
      mentions: [],
      threadAgent: undefined,
      members: idleMembers,
    })
    expect(result.targets).toEqual([])
    expect(result.rule).toBe("infer")
  })
})

// ---------------------------------------------------------------------------
// buildDispatchPrompt
// ---------------------------------------------------------------------------

describe("buildDispatchPrompt", () => {
  it("includes the message in the prompt", () => {
    const prompt = buildDispatchPrompt("fix the login bug", idleMembers)
    expect(prompt).toContain("fix the login bug")
  })

  it("lists all members with their status", () => {
    const prompt = buildDispatchPrompt("test", idleMembers)
    expect(prompt).toContain("agent-alice")
    expect(prompt).toContain("idle")
    expect(prompt).toContain("agent-bob")
    expect(prompt).toContain("busy")
  })

  it("instructs the model to reply with only the agent name", () => {
    const prompt = buildDispatchPrompt("test", idleMembers)
    expect(prompt.toLowerCase()).toContain("only the agent name")
  })
})
