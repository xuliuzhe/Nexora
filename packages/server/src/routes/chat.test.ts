import { describe, it, expect, beforeAll, afterAll } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";

// Set NEXORA_DATA_DIR to a temp dir BEFORE importing app
const tempDir = await mkdtemp(join(tmpdir(), "nexora-chat-test-"));
process.env.NEXORA_DATA_DIR = tempDir;

const { app } = await import("../index.js");

afterAll(async () => {
  await rm(tempDir, { recursive: true, force: true });
});

describe("Chat API", () => {
  let conversationId: string;

  it("GET /api/chat/conversations returns empty list", async () => {
    const res = await app.request("/api/chat/conversations");
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body).toEqual([]);
  });

  it("POST /api/chat/conversations creates a conversation", async () => {
    const res = await app.request("/api/chat/conversations", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ title: "Test Chat" }),
    });
    expect(res.status).toBe(201);
    const body = await res.json();
    expect(body.id).toBeDefined();
    expect(body.title).toBe("Test Chat");
    conversationId = body.id;
  });

  it("POST messages + GET messages round-trip", async () => {
    // Send a message
    const sendRes = await app.request(
      `/api/chat/conversations/${conversationId}/messages`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ content: "Hello" }),
      },
    );
    expect(sendRes.status).toBe(200);
    const reply = await sendRes.json();
    expect(reply.role).toBe("assistant");
    expect(reply.content).toBe("[Echo] Hello");

    // Get messages
    const getRes = await app.request(
      `/api/chat/conversations/${conversationId}/messages`,
    );
    expect(getRes.status).toBe(200);
    const messages = await getRes.json();
    expect(messages).toHaveLength(2);
    expect(messages[0].role).toBe("user");
    expect(messages[0].content).toBe("Hello");
    expect(messages[1].role).toBe("assistant");
    expect(messages[1].content).toBe("[Echo] Hello");
  });
});
