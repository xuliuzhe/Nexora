import { describe, it, expect, afterAll } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { Hono } from "hono";
import { createChatRoutes } from "./chat.js";

// Use an isolated temp dir for this test
const tempDir = await mkdtemp(join(tmpdir(), "nexora-chat-test-"));

// Create a test app with echo-mode chat routes pointing to temp dir
process.env.NEXORA_DATA_DIR = tempDir;
const testApp = new Hono();
testApp.route("/api/chat", createChatRoutes());

afterAll(async () => {
  await rm(tempDir, { recursive: true, force: true });
  delete process.env.NEXORA_DATA_DIR;
});

describe("Chat API", () => {
  let conversationId: string;

  it("GET /api/chat/conversations returns empty list", async () => {
    const res = await testApp.request("/api/chat/conversations");
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body).toEqual([]);
  });

  it("POST /api/chat/conversations creates a conversation", async () => {
    const res = await testApp.request("/api/chat/conversations", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ title: "Test Chat" }),
    });
    expect(res.status).toBe(201);
    const body = (await res.json()) as any;
    expect(body.id).toBeDefined();
    expect(body.title).toBe("Test Chat");
    conversationId = body.id;
  });

  it("POST messages + GET messages round-trip", async () => {
    const sendRes = await testApp.request(
      `/api/chat/conversations/${conversationId}/messages`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ content: "Hello" }),
      },
    );
    expect(sendRes.status).toBe(200);
    const reply = (await sendRes.json()) as any;
    expect(reply.role).toBe("assistant");
    expect(reply.content).toBe("[Echo] Hello");

    const getRes = await testApp.request(
      `/api/chat/conversations/${conversationId}/messages`,
    );
    expect(getRes.status).toBe(200);
    const messages = (await getRes.json()) as any[];
    expect(messages).toHaveLength(2);
    expect(messages[0].role).toBe("user");
    expect(messages[1].content).toBe("[Echo] Hello");
  });
});
