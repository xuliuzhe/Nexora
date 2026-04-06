import { describe, test, expect, beforeEach, afterEach } from "bun:test"
import { mkdtemp, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { TaskStore } from "./task"

describe("TaskStore (v3)", () => {
  let dir: string
  let store: TaskStore
  const channelId = "test-channel-abc"

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), "nexora-task-v3-test-"))
    store = new TaskStore(dir)
  })

  afterEach(async () => {
    await rm(dir, { recursive: true, force: true })
  })

  // -------------------------------------------------------------------------
  // create
  // -------------------------------------------------------------------------

  test("create 返回带 uuid id 的 Task", async () => {
    const t = await store.create(channelId, {
      title: "修复登录 Bug",
      description: "用户无法登录",
    })
    expect(t.id).toBeDefined()
    expect(t.id).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/,
    )
    expect(t.status).toBe("todo")
    expect(t.channelId).toBe(channelId)
    expect(t.title).toBe("修复登录 Bug")
    expect(t.verifyCount).toBe(0)
    expect(t.dependsOn).toEqual([])
    expect(t.evidence).toEqual([])
    expect(t.acceptanceCriteria).toEqual([])
  })

  test("create 支持 acceptanceCriteria 和 dependsOn", async () => {
    const t = await store.create(channelId, {
      title: "实现 API",
      description: "实现新接口",
      acceptanceCriteria: ["返回 200", "响应时间 < 100ms"],
      dependsOn: ["dep-task-id"],
      maxVerifyAttempts: 5,
    })
    expect(t.acceptanceCriteria).toEqual(["返回 200", "响应时间 < 100ms"])
    expect(t.dependsOn).toEqual(["dep-task-id"])
    expect(t.maxVerifyAttempts).toBe(5)
  })

  test("create 支持 assignee 和 verifier", async () => {
    const t = await store.create(channelId, {
      title: "审查代码",
      description: "审查 PR",
      assignee: "coder",
      verifier: "reviewer",
    })
    expect(t.assignee).toBe("coder")
    expect(t.verifier).toBe("reviewer")
  })

  // -------------------------------------------------------------------------
  // list
  // -------------------------------------------------------------------------

  test("list 返回频道的所有任务", async () => {
    await store.create(channelId, { title: "A", description: "task a" })
    await store.create(channelId, { title: "B", description: "task b" })
    const list = await store.list(channelId)
    expect(list).toHaveLength(2)
  })

  test("list 按 status 过滤", async () => {
    const t1 = await store.create(channelId, { title: "A", description: "a" })
    await store.create(channelId, { title: "B", description: "b" })
    await store.update(channelId, t1.id, { status: "done" })

    const done = await store.list(channelId, { status: "done" })
    expect(done).toHaveLength(1)
    expect(done[0].title).toBe("A")

    const todo = await store.list(channelId, { status: "todo" })
    expect(todo).toHaveLength(1)
    expect(todo[0].title).toBe("B")
  })

  test("list 按 assignee 过滤", async () => {
    await store.create(channelId, { title: "A", description: "a", assignee: "alice" })
    await store.create(channelId, { title: "B", description: "b", assignee: "bob" })

    const aliceTasks = await store.list(channelId, { assignee: "alice" })
    expect(aliceTasks).toHaveLength(1)
    expect(aliceTasks[0].title).toBe("A")
  })

  test("list 无任务时返回空数组", async () => {
    const list = await store.list(channelId)
    expect(list).toEqual([])
  })

  // -------------------------------------------------------------------------
  // get
  // -------------------------------------------------------------------------

  test("get 返回指定任务", async () => {
    const t = await store.create(channelId, { title: "找我", description: "desc" })
    const got = await store.get(channelId, t.id)
    expect(got).not.toBeNull()
    expect(got!.title).toBe("找我")
  })

  test("get 不存在的任务返回 null", async () => {
    const got = await store.get(channelId, "nonexistent-id")
    expect(got).toBeNull()
  })

  // -------------------------------------------------------------------------
  // update
  // -------------------------------------------------------------------------

  test("update 更改任务状态", async () => {
    const t = await store.create(channelId, { title: "执行任务", description: "desc" })
    const updated = await store.update(channelId, t.id, { status: "executing" })
    expect(updated.status).toBe("executing")
    expect(updated.id).toBe(t.id)

    // get 应返回最新状态
    const got = await store.get(channelId, t.id)
    expect(got!.status).toBe("executing")
  })

  test("update 更新 evidence 和 verifyCount", async () => {
    const t = await store.create(channelId, { title: "验证任务", description: "desc" })
    const updated = await store.update(channelId, t.id, {
      status: "verifying",
      evidence: ["测试通过", "日志截图"],
      verifyCount: 1,
    })
    expect(updated.evidence).toEqual(["测试通过", "日志截图"])
    expect(updated.verifyCount).toBe(1)
  })

  test("update 多次更新，get 返回最新值（last wins）", async () => {
    const t = await store.create(channelId, { title: "演进任务", description: "desc" })
    await store.update(channelId, t.id, { status: "executing" })
    await store.update(channelId, t.id, { status: "verifying" })
    await store.update(channelId, t.id, { status: "done" })

    const got = await store.get(channelId, t.id)
    expect(got!.status).toBe("done")
  })

  test("update 对不存在的任务抛出错误", async () => {
    await expect(
      store.update(channelId, "nonexistent-id", { status: "done" }),
    ).rejects.toThrow()
  })

  test("update 保留 id、channelId、createdAt 不变", async () => {
    const t = await store.create(channelId, { title: "保留字段", description: "desc" })
    await new Promise((resolve) => setTimeout(resolve, 5))
    const updated = await store.update(channelId, t.id, { status: "done" })
    expect(updated.id).toBe(t.id)
    expect(updated.channelId).toBe(t.channelId)
    expect(updated.createdAt).toBe(t.createdAt)
    expect(updated.updatedAt).not.toBe(t.updatedAt)
  })

  // -------------------------------------------------------------------------
  // getReadyTasks
  // -------------------------------------------------------------------------

  test("getReadyTasks 返回 dependsOn 全部完成的 todo 任务", async () => {
    const dep = await store.create(channelId, { title: "依赖任务", description: "dep" })
    await store.update(channelId, dep.id, { status: "done" })

    const ready = await store.create(channelId, {
      title: "就绪任务",
      description: "ready",
      dependsOn: [dep.id],
    })

    const blocked = await store.create(channelId, {
      title: "阻塞任务",
      description: "blocked",
      dependsOn: ["not-done-id"],
    })

    const readyTasks = await store.getReadyTasks(channelId)
    expect(readyTasks.map((t) => t.id)).toContain(ready.id)
    expect(readyTasks.map((t) => t.id)).not.toContain(blocked.id)
  })

  test("getReadyTasks 包含无依赖的 todo 任务", async () => {
    const t = await store.create(channelId, { title: "无依赖", description: "free" })
    const readyTasks = await store.getReadyTasks(channelId)
    expect(readyTasks.map((t2) => t2.id)).toContain(t.id)
  })

  test("getReadyTasks 不包含非 todo 状态的任务", async () => {
    const t = await store.create(channelId, { title: "执行中", description: "exec" })
    await store.update(channelId, t.id, { status: "executing" })
    const readyTasks = await store.getReadyTasks(channelId)
    expect(readyTasks.map((t2) => t2.id)).not.toContain(t.id)
  })

  // -------------------------------------------------------------------------
  // delete
  // -------------------------------------------------------------------------

  test("delete 删除任务，list 中不再出现", async () => {
    const t = await store.create(channelId, { title: "删除我", description: "del" })
    await store.delete(channelId, t.id)
    const list = await store.list(channelId)
    expect(list.map((x) => x.id)).not.toContain(t.id)

    const got = await store.get(channelId, t.id)
    expect(got).toBeNull()
  })

  test("delete 不存在的任务抛出错误", async () => {
    await expect(store.delete(channelId, "nonexistent-id")).rejects.toThrow()
  })

  test("delete 一个任务不影响其他任务", async () => {
    const t1 = await store.create(channelId, { title: "保留", description: "keep" })
    const t2 = await store.create(channelId, { title: "删除", description: "del" })
    await store.delete(channelId, t2.id)
    const list = await store.list(channelId)
    expect(list).toHaveLength(1)
    expect(list[0].id).toBe(t1.id)
  })
})
