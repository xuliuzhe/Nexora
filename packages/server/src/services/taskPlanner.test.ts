import { describe, expect, it, beforeEach } from "bun:test"
import { mkdtemp, rm } from "node:fs/promises"
import { join } from "node:path"
import { tmpdir } from "node:os"
import { TaskStore } from "../storage/task"
import { TaskPlanner } from "./taskPlanner"

describe("TaskPlanner", () => {
  let taskStore: TaskStore
  let planner: TaskPlanner
  let tempDir: string
  const channelId = "test-channel"

  beforeEach(async () => {
    tempDir = await mkdtemp(join(tmpdir(), "task-planner-"))
    taskStore = new TaskStore(tempDir)
    planner = new TaskPlanner(taskStore)
  })

  // -------------------------------------------------------------------------
  // quickDetect
  // -------------------------------------------------------------------------

  describe("quickDetect", () => {
    it("returns 'yes' when asTask is true", () => {
      expect(planner.quickDetect("随便说点什么", 0, true)).toBe("yes")
    })

    it("returns 'yes' for multi-mention + chain keyword", () => {
      expect(planner.quickDetect("@小张 修复 bug，完了叫老王审查", 2, false)).toBe("yes")
    })

    it("returns 'yes' for single mention + chain keyword", () => {
      expect(planner.quickDetect("@小张 修复 bug，完了叫老王审查", 1, false)).toBe("yes")
    })

    it("returns 'maybe' for multi-mention without chain keyword", () => {
      expect(planner.quickDetect("@小张 @老王 你们审查下", 2, false)).toBe("maybe")
    })

    it("returns 'no' for single mention without chain keyword", () => {
      expect(planner.quickDetect("@小张 你觉得这样好吗？", 1, false)).toBe("no")
    })

    it("returns 'no' for no mentions", () => {
      expect(planner.quickDetect("大家好", 0, false)).toBe("no")
    })
  })

  // -------------------------------------------------------------------------
  // plan — rule-based
  // -------------------------------------------------------------------------

  describe("plan", () => {
    const agents = [
      { dirName: "programmer", displayName: "程序员小张" },
      { dirName: "architect", displayName: "架构师老王" },
    ]

    it("returns null for simple chat (no task needed)", async () => {
      const result = await planner.plan(
        channelId,
        "@programmer 你觉得这样好吗？",
        ["programmer"],
        false,
        agents,
      )
      expect(result).toBeNull()
    })

    it("creates task chain for chained mentions", async () => {
      const result = await planner.plan(
        channelId,
        "@程序员小张 修复 updateV6，完了叫老王审查",
        ["programmer"],
        false,
        [agents[0]],
        agents,
      )

      expect(result).not.toBeNull()
      expect(result!.tasks).toHaveLength(2)

      const [task1, task2] = result!.tasks
      expect(task1.assignee).toBe("programmer")
      expect(task1.dependsOn).toEqual([])
      expect(task2.assignee).toBe("architect")
      expect(task2.dependsOn).toEqual([task1.id])
    })

    it("creates parallel tasks for multi-mention without chain keyword", async () => {
      const result = await planner.plan(
        channelId,
        "@programmer @architect 你们审查下最近改动",
        ["programmer", "architect"],
        false,
        agents,
      )

      expect(result).not.toBeNull()
      expect(result!.tasks).toHaveLength(2)

      const [task1, task2] = result!.tasks
      expect(task1.assignee).toBe("programmer")
      expect(task1.dependsOn).toEqual([])
      expect(task2.assignee).toBe("architect")
      expect(task2.dependsOn).toEqual([])
    })

    it("creates single task when asTask=true with single mention", async () => {
      const result = await planner.plan(
        channelId,
        "@programmer 看看这段代码",
        ["programmer"],
        true,
        agents,
      )

      expect(result).not.toBeNull()
      expect(result!.tasks).toHaveLength(1)
      expect(result!.tasks[0].assignee).toBe("programmer")
      expect(result!.tasks[0].status).toBe("todo")
    })

    it("persists tasks to store", async () => {
      await planner.plan(
        channelId,
        "@programmer @architect 修好之后叫老王审查",
        ["programmer", "architect"],
        false,
        agents,
      )

      const stored = await taskStore.list(channelId)
      expect(stored).toHaveLength(2)
    })

    it("resolves implicit agent references as downstream tasks", async () => {
      const result = await planner.plan(
        channelId,
        "@programmer 看看代码质量，完了叫老王审查下",
        ["programmer"],
        false,
        [{ dirName: "programmer", displayName: "程序员小张" }],
        agents,
      )

      expect(result).not.toBeNull()
      expect(result!.tasks).toHaveLength(2)

      const [task1, task2] = result!.tasks
      // Explicit @mention runs first
      expect(task1.assignee).toBe("programmer")
      expect(task1.dependsOn).toEqual([])
      // Implicit reference depends on explicit
      expect(task2.assignee).toBe("architect")
      expect(task2.dependsOn).toEqual([task1.id])
      expect(task2.title).toContain("后续任务")
    })

    it("@mentioned agent starts first, not the implicit one", async () => {
      // "@architect 叫小张修复" → architect first, programmer second
      const result = await planner.plan(
        channelId,
        "@architect 叫小张修复这个 bug",
        ["architect"],
        false,
        [{ dirName: "architect", displayName: "架构师老王" }],
        agents,
      )

      expect(result).not.toBeNull()
      expect(result!.tasks).toHaveLength(2)

      const [task1, task2] = result!.tasks
      expect(task1.assignee).toBe("architect")
      expect(task1.dependsOn).toEqual([])
      expect(task2.assignee).toBe("programmer")
      expect(task2.dependsOn).toEqual([task1.id])
    })
  })
})
