import { describe, expect, it, mock, beforeEach } from "bun:test"
import {
  MAX_DELEGATE_DEPTH,
  MAX_CONCURRENT_CHILDREN,
  executeDelegateTask,
  validateDelegateInput,
  type DelegateContext,
} from "./delegateTask.js"

// Mock the sdkAgent module
const mockRunAgentQuery = mock(() =>
  Promise.resolve({ text: "Task completed successfully", sessionId: "test" }),
)

// We need to mock at the module level
// For now, test the validation and structure

describe("delegateTask", () => {
  describe("constants", () => {
    it("has correct MAX_DELEGATE_DEPTH", () => {
      expect(MAX_DELEGATE_DEPTH).toBe(2)
    })

    it("has correct MAX_CONCURRENT_CHILDREN", () => {
      expect(MAX_CONCURRENT_CHILDREN).toBe(3)
    })
  })

  describe("validateDelegateInput", () => {
    it("accepts single task with goal", () => {
      const input = validateDelegateInput({
        goal: "Fix the bug",
        context: "In file.ts",
      })
      expect(input.goal).toBe("Fix the bug")
      expect(input.context).toBe("In file.ts")
    })

    it("accepts batch tasks", () => {
      const input = validateDelegateInput({
        tasks: [
          { goal: "Task A" },
          { goal: "Task B", context: "Context B" },
        ],
      })
      expect(input.tasks).toHaveLength(2)
      expect(input.tasks?.[0].goal).toBe("Task A")
      expect(input.tasks?.[1].context).toBe("Context B")
    })

    it("rejects null input", () => {
      expect(() => validateDelegateInput(null)).toThrow("must be an object")
    })

    it("rejects input without goal or tasks", () => {
      expect(() => validateDelegateInput({})).toThrow(
        "Must provide either 'goal' or 'tasks'",
      )
    })

    it("rejects non-array tasks", () => {
      expect(() => validateDelegateInput({ tasks: "not array" })).toThrow(
        "'tasks' must be an array",
      )
    })

    it("rejects tasks without goal", () => {
      expect(() =>
        validateDelegateInput({ tasks: [{ context: "no goal" }] }),
      ).toThrow("must have a 'goal' string")
    })

    it("accepts tasks with toolsets", () => {
      const input = validateDelegateInput({
        goal: "Test",
        toolsets: ["Read", "Write"],
      })
      expect(input.toolsets).toEqual(["Read", "Write"])
    })
  })

  describe("executeDelegateTask", () => {
    const baseCtx: DelegateContext = {
      depth: 0,
      parentAgent: "test-agent",
      cwd: "/tmp/test",
      agentsDir: "/agents",
      modelConfig: {
        cheap: "claude-haiku-4-5",
        standard: "claude-sonnet-4-5",
        expensive: "claude-opus-4-5",
      },
    }

    it("rejects when depth limit reached", async () => {
      const ctx = { ...baseCtx, depth: MAX_DELEGATE_DEPTH }
      const result = await executeDelegateTask({ goal: "Test" }, ctx)

      expect(result.results).toHaveLength(1)
      expect(result.results[0].status).toBe("error")
      expect(result.results[0].error).toContain("depth limit reached")
    })

    it("rejects when no tasks provided", async () => {
      const result = await executeDelegateTask({}, baseCtx)

      expect(result.results).toHaveLength(1)
      expect(result.results[0].status).toBe("error")
      expect(result.results[0].error).toContain("No tasks provided")
    })

    it("returns totalDurationMs", async () => {
      const result = await executeDelegateTask({}, baseCtx)
      expect(result.totalDurationMs).toBeGreaterThanOrEqual(0)
    })
  })
})
