import { describe, test, expect, beforeEach, afterEach } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { ChannelStore } from "./channel";

describe("ChannelStore", () => {
  let dir: string;
  let store: ChannelStore;

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), "nexora-channel-test-"));
    store = new ChannelStore(dir);
  });

  afterEach(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  test("create returns a channel with id, name, type, members", async () => {
    const ch = await store.create({
      name: "#all",
      type: "channel",
      members: ["user", "code-assistant"],
    });
    expect(ch.id).toBeDefined();
    expect(ch.name).toBe("#all");
    expect(ch.type).toBe("channel");
    expect(ch.members).toEqual(["user", "code-assistant"]);
    expect(ch._meta).toBe(true);
  });

  test("list returns all channels ordered by creation", async () => {
    await store.create({ name: "#all", type: "channel", members: ["user"] });
    await store.create({ name: "DM:bot", type: "dm", members: ["user", "bot"] });
    const list = await store.list();
    expect(list).toHaveLength(2);
  });

  test("list returns empty array when no channels exist", async () => {
    const list = await store.list();
    expect(list).toEqual([]);
  });

  test("get returns the channel meta", async () => {
    const ch = await store.create({ name: "#dev", type: "channel", members: ["user"] });
    const got = await store.get(ch.id);
    expect(got).not.toBeNull();
    expect(got!.name).toBe("#dev");
  });

  test("get returns null for non-existent channel", async () => {
    const got = await store.get("non-existent");
    expect(got).toBeNull();
  });

  test("appendMessage and getMainMessages work", async () => {
    const ch = await store.create({ name: "#test", type: "channel", members: ["user"] });
    await store.appendMessage(ch.id, {
      id: "msg-1",
      channelId: ch.id,
      sender: { type: "user", name: "user" },
      content: "Hello",
      mentions: [],
      role: "user",
      createdAt: new Date().toISOString(),
    });
    await store.appendMessage(ch.id, {
      id: "msg-2",
      channelId: ch.id,
      sender: { type: "agent", name: "bot" },
      content: "Hi!",
      mentions: [],
      role: "assistant",
      createdAt: new Date().toISOString(),
    });
    const msgs = await store.getMainMessages(ch.id);
    expect(msgs).toHaveLength(2);
    expect(msgs[0].content).toBe("Hello");
    expect(msgs[1].content).toBe("Hi!");
  });

  test("incrementReplyCount updates the reply count", async () => {
    const ch = await store.create({ name: "#test", type: "channel", members: ["user"] });
    await store.appendMessage(ch.id, {
      id: "msg-1",
      channelId: ch.id,
      sender: { type: "user", name: "user" },
      content: "Parent",
      mentions: [],
      role: "user",
      createdAt: new Date().toISOString(),
    });
    await store.incrementReplyCount(ch.id, "msg-1");
    await store.incrementReplyCount(ch.id, "msg-1");
    const msgs = await store.getMainMessages(ch.id);
    expect(msgs[0].replyCount).toBe(2);
  });

  test("getThreadMessages returns only thread replies", async () => {
    const ch = await store.create({ name: "#test", type: "channel", members: ["user"] });
    await store.appendMessage(ch.id, {
      id: "msg-1",
      channelId: ch.id,
      sender: { type: "user", name: "user" },
      content: "Parent",
      mentions: [],
      role: "user",
      createdAt: new Date().toISOString(),
    });
    await store.appendMessage(ch.id, {
      id: "msg-2",
      channelId: ch.id,
      parentId: "msg-1",
      sender: { type: "agent", name: "bot" },
      content: "Reply",
      mentions: [],
      role: "assistant",
      createdAt: new Date().toISOString(),
    });
    const threads = await store.getThreadMessages(ch.id, "msg-1");
    expect(threads).toHaveLength(1);
    expect(threads[0].content).toBe("Reply");

    const main = await store.getMainMessages(ch.id);
    expect(main).toHaveLength(1);
    expect(main[0].content).toBe("Parent");
  });

  test("update modifies channel name and members", async () => {
    const ch = await store.create({ name: "#old", type: "channel", members: ["user"] });
    const updated = await store.update(ch.id, { name: "#new", members: ["user", "bot"] });
    expect(updated).not.toBeNull();
    expect(updated!.name).toBe("#new");
    expect(updated!.members).toEqual(["user", "bot"]);
    const got = await store.get(ch.id);
    expect(got!.name).toBe("#new");
  });

  test("update returns null for non-existent channel", async () => {
    const result = await store.update("non-existent", { name: "#x" });
    expect(result).toBeNull();
  });

  test("delete removes a channel", async () => {
    const ch = await store.create({ name: "#doomed", type: "channel", members: ["user"] });
    const deleted = await store.delete(ch.id);
    expect(deleted).toBe(true);
    const got = await store.get(ch.id);
    expect(got).toBeNull();
    const list = await store.list();
    expect(list).toHaveLength(0);
  });

  test("delete returns false for non-existent channel", async () => {
    const deleted = await store.delete("non-existent");
    expect(deleted).toBe(false);
  });

  test("appendMessage silently skips non-existent channel", async () => {
    await store.appendMessage("non-existent-id", {
      id: "msg-1",
      channelId: "non-existent-id",
      sender: { type: "user", name: "user" },
      content: "Ghost message",
      mentions: [],
      role: "user",
      createdAt: new Date().toISOString(),
    });
    const got = await store.get("non-existent-id");
    expect(got).toBeNull();
  });
});
