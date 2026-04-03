import { describe, test, expect, beforeEach, afterEach } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { ConversationStore } from "./conversation";

describe("ConversationStore", () => {
  let dir: string;
  let store: ConversationStore;

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), "nexora-conv-test-"));
    store = new ConversationStore(dir);
  });

  afterEach(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  test("create returns a conversation with id, title, channel, createdAt", async () => {
    const conv = await store.create({ title: "Test Chat", channel: "web" });
    expect(conv.id).toBeDefined();
    expect(typeof conv.id).toBe("string");
    expect(conv.title).toBe("Test Chat");
    expect(conv.channel).toBe("web");
    expect(conv.createdAt).toBeDefined();
  });

  test("list returns all conversations ordered by creation", async () => {
    await store.create({ title: "Chat A", channel: "web" });
    await store.create({ title: "Chat B", channel: "feishu" });
    await store.create({ title: "Chat C", channel: "web" });

    const list = await store.list();
    expect(list).toHaveLength(3);
    expect(list[0].title).toBe("Chat A");
    expect(list[1].title).toBe("Chat B");
    expect(list[2].title).toBe("Chat C");
  });

  test("list returns empty array when no conversations exist", async () => {
    const list = await store.list();
    expect(list).toEqual([]);
  });

  test("appendMessage adds a message to the conversation", async () => {
    const conv = await store.create({ title: "Msg Test", channel: "web" });
    await store.appendMessage(conv.id, {
      role: "user",
      content: "Hello!",
    });
    await store.appendMessage(conv.id, {
      role: "assistant",
      content: "Hi there!",
    });

    const messages = await store.getMessages(conv.id);
    expect(messages).toHaveLength(2);
    expect(messages[0].role).toBe("user");
    expect(messages[0].content).toBe("Hello!");
    expect(messages[1].role).toBe("assistant");
    expect(messages[1].content).toBe("Hi there!");
  });

  test("getMessages returns empty array for conversation with no messages", async () => {
    const conv = await store.create({ title: "Empty", channel: "web" });
    const messages = await store.getMessages(conv.id);
    expect(messages).toEqual([]);
  });

  test("getMessages skips the _meta line", async () => {
    const conv = await store.create({ title: "Meta Skip", channel: "web" });
    await store.appendMessage(conv.id, { role: "user", content: "test" });
    const messages = await store.getMessages(conv.id);
    // Should NOT include the _meta line
    expect(messages.every((m: any) => !m._meta)).toBe(true);
    expect(messages).toHaveLength(1);
  });

  test("create generates unique ids for each conversation", async () => {
    const c1 = await store.create({ title: "A", channel: "web" });
    const c2 = await store.create({ title: "B", channel: "web" });
    const c3 = await store.create({ title: "C", channel: "web" });
    const ids = new Set([c1.id, c2.id, c3.id]);
    expect(ids.size).toBe(3);
  });
});
