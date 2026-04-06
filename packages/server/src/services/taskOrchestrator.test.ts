import { describe, expect, it, beforeEach, mock } from "bun:test"
import { mkdtemp } from "node:fs/promises"
import { join } from "node:path"
import { tmpdir } from "node:os"

// Mock broadcast before importing modules that use it
mock.module("../routes/ws", () => ({
  broadcast: () => {},
}))

import { TaskStore } from "../storage/task"
import { TaskOrchestrator } from "./taskOrchestrator"

describe("TaskOrchestrator", () => {
  let taskStore: TaskStore
  let orchestrator: TaskOrchestrator
  let tempDir: string
  const channelId = "test-channel"

  beforeEach(async () => {
    tempDir = await mkdtemp(join(tmpdir(), "task-orch-"))
    taskStore = new TaskStore(tempDir)
    orchestrator = new TaskOrchestrator(taskStore)
  })

  describe("startReadyTasks", () => {
    it("starts tasks with no dependencies", async () => {
      const triggered: string[] = []
      orchestrator.onTaskReady(async (_ch, task) => {
        triggered.push(task.id)
      })

      const t1 = await taskStore.create(channelId, {
        title: "Task 1",
        description: "First task",
        assignee: "programmer",
      })

      const started = await orchestrator.startReadyTasks(channelId)
      expect(started).toHaveLength(1)
      expect(started[0].status).toBe("executing")

      // Wait a tick for async callback
      await new Promise((r) => setTimeout(r, 10))
      expect(triggered).toContain(t1.id)
    })

    it("does not start tasks with unmet dependencies", async () => {
      const t1 = await taskStore.create(channelId, {
        title: "Task 1",
        description: "First task",
        assignee: "programmer",
      })

      await taskStore.create(channelId, {
        title: "Task 2",
        description: "Second task",
        assignee: "architect",
        dependsOn: [t1.id],
      })

      const started = await orchestrator.startReadyTasks(channelId)
      expect(started).toHaveLength(1)
      expect(started[0].id).toBe(t1.id)
    })

    it("skips tasks already in executing state", async () => {
      await taskStore.create(channelId, {
        title: "Task 1",
        description: "First task",
        assignee: "programmer",
      })

      await orchestrator.startReadyTasks(channelId)

      const secondRun = await orchestrator.startReadyTasks(channelId)
      expect(secondRun).toHaveLength(0)
    })
  })

  describe("completeTask", () => {
    it("marks task as done", async () => {
      const t1 = await taskStore.create(channelId, {
        title: "Task 1",
        description: "First task",
        assignee: "programmer",
      })

      await taskStore.update(channelId, t1.id, {
        status: "executing",
        previousStatus: "todo",
      })

      await orchestrator.completeTask(channelId, t1.id)

      const updated = await taskStore.get(channelId, t1.id)
      expect(updated!.status).toBe("done")
    })

    it("unblocks and starts downstream tasks after completion", async () => {
      const triggered: string[] = []
      orchestrator.onTaskReady(async (_ch, task) => {
        triggered.push(task.id)
      })

      const t1 = await taskStore.create(channelId, {
        title: "Task 1",
        description: "First task",
        assignee: "programmer",
      })

      const t2 = await taskStore.create(channelId, {
        title: "Task 2",
        description: "Second task",
        assignee: "architect",
        dependsOn: [t1.id],
      })

      await taskStore.update(channelId, t1.id, {
        status: "executing",
        previousStatus: "todo",
      })

      await orchestrator.completeTask(channelId, t1.id)

      await new Promise((r) => setTimeout(r, 10))

      const t2Updated = await taskStore.get(channelId, t2.id)
      expect(t2Updated!.status).toBe("executing")
      expect(triggered).toContain(t2.id)
    })
  })
})
