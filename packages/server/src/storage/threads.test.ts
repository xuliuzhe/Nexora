import { describe, test, expect, beforeAll, afterAll } from "bun:test"
import { mkdtemp, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { ChannelStore } from "./channel.js"
import type { ThreadSummary } from "@nexora/shared"

describe("ChannelStore - Threads", () => {
  let testDir: string
  let store: ChannelStore

  beforeAll(async () => {
    testDir = await mkdtemp(join(tmpdir(), "nexora-threads-test-"))
    store = new ChannelStore(testDir)
  })

  afterAll(async () => {
    await rm(testDir, { recursive: true, force: true })
  })

  test("getThreadSummaries 返回空数组当频道不存在", async () => {
    const summaries = await store.getThreadSummaries("non-existent")
    expect(summaries).toEqual([])
  })

  test("getThreadSummaries 正确聚合线程回复", async () => {
    // 创建频道
    const channel = await store.create({
      name: "test-channel",
      type: "channel",
      members: ["user", "agent-a"],
    })

    // 发送主消息
    const mainMsg = await store.addMessage(channel.id, {
      author: { type: "user", name: "user" },
      content: "这是主消息",
      mentions: [],
    })

    // 发送两条线程回复
    await store.addMessage(channel.id, {
      author: { type: "agent", name: "agent-a", displayName: "Agent A" },
      content: "第一条回复",
      mentions: [],
      threadId: mainMsg.id,
    })

    // 等待 1ms 确保时间戳不同
    await new Promise((resolve) => setTimeout(resolve, 1))

    const reply2 = await store.addMessage(channel.id, {
      author: { type: "agent", name: "agent-a", displayName: "Agent A" },
      content: "第二条回复",
      mentions: [],
      threadId: mainMsg.id,
    })

    // 获取线程摘要
    const summaries = await store.getThreadSummaries(channel.id)

    expect(summaries.length).toBe(1)
    const summary = summaries[0]

    expect(summary.parentMessage.id).toBe(mainMsg.id)
    expect(summary.parentMessage.content).toBe("这是主消息")
    expect(summary.parentMessage.sender.type).toBe("user")
    expect(summary.channelId).toBe(channel.id)
    expect(summary.channelName).toBe("test-channel")
    expect(summary.replyCount).toBe(2)
    expect(summary.lastReplyAt).toBe(reply2.createdAt)
  })

  test("getThreadSummaries 忽略没有回复的消息", async () => {
    const channel = await store.create({
      name: "test-channel-2",
      type: "channel",
      members: ["user"],
    })

    // 只发主消息,无回复
    await store.addMessage(channel.id, {
      author: { type: "user", name: "user" },
      content: "孤独的消息",
      mentions: [],
    })

    const summaries = await store.getThreadSummaries(channel.id)
    expect(summaries.length).toBe(0)
  })

  test("getThreadSummaries 处理多个线程", async () => {
    const channel = await store.create({
      name: "test-channel-3",
      type: "channel",
      members: ["user", "agent-a"],
    })

    // 第一个线程
    const msg1 = await store.addMessage(channel.id, {
      author: { type: "user", name: "user" },
      content: "线程1",
      mentions: [],
    })

    await store.addMessage(channel.id, {
      author: { type: "agent", name: "agent-a" },
      content: "回复线程1",
      mentions: [],
      threadId: msg1.id,
    })

    // 第二个线程
    const msg2 = await store.addMessage(channel.id, {
      author: { type: "user", name: "user" },
      content: "线程2",
      mentions: [],
    })

    await store.addMessage(channel.id, {
      author: { type: "agent", name: "agent-a" },
      content: "回复线程2-A",
      mentions: [],
      threadId: msg2.id,
    })

    await store.addMessage(channel.id, {
      author: { type: "agent", name: "agent-a" },
      content: "回复线程2-B",
      mentions: [],
      threadId: msg2.id,
    })

    const summaries = await store.getThreadSummaries(channel.id)
    expect(summaries.length).toBe(2)

    const thread1 = summaries.find((s) => s.parentMessage.content === "线程1")
    const thread2 = summaries.find((s) => s.parentMessage.content === "线程2")

    expect(thread1?.replyCount).toBe(1)
    expect(thread2?.replyCount).toBe(2)
  })

  test("getThreadSummaries 截断长内容到100字符", async () => {
    const channel = await store.create({
      name: "test-channel-4",
      type: "channel",
      members: ["user", "agent-a"],
    })

    const longContent = "这是一条很长的消息".repeat(20) // > 100 字符
    const mainMsg = await store.addMessage(channel.id, {
      author: { type: "user", name: "user" },
      content: longContent,
      mentions: [],
    })

    await store.addMessage(channel.id, {
      author: { type: "agent", name: "agent-a" },
      content: "回复",
      mentions: [],
      threadId: mainMsg.id,
    })

    const summaries = await store.getThreadSummaries(channel.id)
    expect(summaries[0].parentMessage.content.length).toBeLessThanOrEqual(100)
  })
})
