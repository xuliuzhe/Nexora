import { describe, test, expect, beforeEach, afterEach } from "bun:test"
import { mkdtemp, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { ChannelStore } from "./channel"

describe("ChannelStore (v3)", () => {
  let dir: string
  let store: ChannelStore

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), "nexora-channel-v3-test-"))
    store = new ChannelStore(dir)
  })

  afterEach(async () => {
    await rm(dir, { recursive: true, force: true })
  })

  // -------------------------------------------------------------------------
  // create / get / list
  // -------------------------------------------------------------------------

  test("create 返回带 id、name、type、members 的 Channel", async () => {
    const ch = await store.create({
      name: "#all",
      type: "channel",
      members: ["user", "code-assistant"],
    })
    expect(ch.id).toBeDefined()
    expect(ch.name).toBe("#all")
    expect(ch.type).toBe("channel")
    expect(ch.members).toEqual(["user", "code-assistant"])
    expect(ch._meta).toBe(true)
    expect(ch.archived).toBe(false)
  })

  test("create 支持 dmAgent 字段", async () => {
    const ch = await store.create({
      name: "DM:bot",
      type: "dm",
      members: ["user", "bot"],
      dmAgent: "bot",
    })
    expect(ch.dmAgent).toBe("bot")
  })

  test("list 返回按创建时间排序的所有 Channel", async () => {
    await store.create({ name: "#all", type: "channel", members: ["user"] })
    await store.create({ name: "DM:bot", type: "dm", members: ["user", "bot"] })
    const list = await store.list()
    expect(list).toHaveLength(2)
    expect(list[0].name).toBe("#all")
  })

  test("list 在无 Channel 时返回空数组", async () => {
    const list = await store.list()
    expect(list).toEqual([])
  })

  test("get 返回最新的 meta", async () => {
    const ch = await store.create({ name: "#dev", type: "channel", members: ["user"] })
    const got = await store.get(ch.id)
    expect(got).not.toBeNull()
    expect(got!.name).toBe("#dev")
  })

  test("get 对不存在的 channel 返回 null", async () => {
    const got = await store.get("non-existent")
    expect(got).toBeNull()
  })

  // -------------------------------------------------------------------------
  // addMessage / getMainMessages / getThreadMessages
  // -------------------------------------------------------------------------

  test("addMessage 返回带 id 和 createdAt 的 Message", async () => {
    const ch = await store.create({ name: "#test", type: "channel", members: ["user"] })
    const msg = await store.addMessage(ch.id, {
      author: { type: "user", name: "alice" },
      content: "Hello",
    })
    expect(msg.id).toBeDefined()
    expect(msg.channelId).toBe(ch.id)
    expect(msg.content).toBe("Hello")
    expect(msg.messageType).toBe("text")
    expect(msg.createdAt).toBeDefined()
  })

  test("addMessage 对不存在的 channel 抛出错误", async () => {
    await expect(
      store.addMessage("nonexistent", {
        author: { type: "user", name: "alice" },
        content: "Hello",
      }),
    ).rejects.toThrow()
  })

  test("getMainMessages 返回无 threadId 的消息", async () => {
    const ch = await store.create({ name: "#test", type: "channel", members: ["user"] })
    await store.addMessage(ch.id, {
      author: { type: "user", name: "alice" },
      content: "主消息",
    })
    await store.addMessage(ch.id, {
      author: { type: "agent", name: "bot" },
      content: "回复",
      threadId: "some-thread-id",
    })
    const main = await store.getMainMessages(ch.id)
    expect(main).toHaveLength(1)
    expect(main[0].content).toBe("主消息")
  })

  test("getMainMessages 支持 limit 选项", async () => {
    const ch = await store.create({ name: "#test", type: "channel", members: ["user"] })
    for (let i = 0; i < 5; i++) {
      await store.addMessage(ch.id, {
        author: { type: "user", name: "alice" },
        content: `消息 ${i}`,
      })
    }
    const main = await store.getMainMessages(ch.id, { limit: 3 })
    expect(main).toHaveLength(3)
  })

  test("getThreadMessages 只返回对应 threadId 的消息", async () => {
    const ch = await store.create({ name: "#test", type: "channel", members: ["user"] })
    const parent = await store.addMessage(ch.id, {
      author: { type: "user", name: "alice" },
      content: "父消息",
    })
    await store.addMessage(ch.id, {
      author: { type: "agent", name: "bot" },
      content: "线程回复 1",
      threadId: parent.id,
    })
    await store.addMessage(ch.id, {
      author: { type: "user", name: "alice" },
      content: "线程回复 2",
      threadId: parent.id,
    })
    // 另一个线程
    await store.addMessage(ch.id, {
      author: { type: "user", name: "alice" },
      content: "其他线程",
      threadId: "other-thread",
    })

    const thread = await store.getThreadMessages(ch.id, parent.id)
    expect(thread).toHaveLength(2)
    expect(thread.every((m) => m.threadId === parent.id)).toBe(true)
  })

  // -------------------------------------------------------------------------
  // addMember / removeMember
  // -------------------------------------------------------------------------

  test("addMember 追加成员并更新 meta", async () => {
    const ch = await store.create({ name: "#test", type: "channel", members: ["user"] })
    await store.addMember(ch.id, "bot")
    const got = await store.get(ch.id)
    expect(got!.members).toContain("bot")
    expect(got!.members).toContain("user")
  })

  test("addMember 对已存在的成员是幂等的", async () => {
    const ch = await store.create({ name: "#test", type: "channel", members: ["user", "bot"] })
    await store.addMember(ch.id, "bot")
    const got = await store.get(ch.id)
    expect(got!.members.filter((m) => m === "bot")).toHaveLength(1)
  })

  test("removeMember 移除成员", async () => {
    const ch = await store.create({
      name: "#test",
      type: "channel",
      members: ["user", "bot"],
    })
    await store.removeMember(ch.id, "bot")
    const got = await store.get(ch.id)
    expect(got!.members).not.toContain("bot")
    expect(got!.members).toContain("user")
  })

  // -------------------------------------------------------------------------
  // update
  // -------------------------------------------------------------------------

  test("update 修改 channel 字段并追加新 meta 行", async () => {
    const ch = await store.create({ name: "#old", type: "channel", members: ["user"] })
    const updated = await store.update(ch.id, { name: "#new", archived: true })
    expect(updated.name).toBe("#new")
    expect(updated.archived).toBe(true)

    // get 应返回最新 meta
    const got = await store.get(ch.id)
    expect(got!.name).toBe("#new")
    expect(got!.archived).toBe(true)
  })

  test("update 对不存在的 channel 抛出错误", async () => {
    await expect(store.update("nonexistent", { name: "#x" })).rejects.toThrow()
  })

  // -------------------------------------------------------------------------
  // updateMessage
  // -------------------------------------------------------------------------

  test("updateMessage 更新消息内容", async () => {
    const ch = await store.create({ name: "#test", type: "channel", members: ["user"] })
    const msg = await store.addMessage(ch.id, {
      author: { type: "agent", name: "bot" },
      content: "原始内容",
    })
    await store.updateMessage(ch.id, msg.id, { content: "更新后的内容" })
    const messages = await store.getMainMessages(ch.id)
    expect(messages).toHaveLength(1)
    expect(messages[0].content).toBe("更新后的内容")
  })

  test("updateMessage 更新消息 metadata", async () => {
    const ch = await store.create({ name: "#test", type: "channel", members: ["user"] })
    const msg = await store.addMessage(ch.id, {
      author: { type: "agent", name: "bot" },
      content: "内容",
      metadata: { streaming: true },
    })
    await store.updateMessage(ch.id, msg.id, { metadata: { streaming: false } })
    const messages = await store.getMainMessages(ch.id)
    expect(messages[0].metadata?.streaming).toBe(false)
  })

  test("updateMessage 对不存在的 channel 抛出错误", async () => {
    await expect(
      store.updateMessage("nonexistent", "msg-id", { content: "x" }),
    ).rejects.toThrow()
  })

  // -------------------------------------------------------------------------
  // JSONL 追加更新，get 返回最新 meta
  // -------------------------------------------------------------------------

  test("多次 update 后 get 返回最新 meta", async () => {
    const ch = await store.create({ name: "#v1", type: "channel", members: ["user"] })
    await store.update(ch.id, { name: "#v2" })
    await store.update(ch.id, { name: "#v3" })
    const got = await store.get(ch.id)
    expect(got!.name).toBe("#v3")
  })
})
