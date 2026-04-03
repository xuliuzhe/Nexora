import { describe, test, expect } from "bun:test";
import { mkdtemp, rm, readFile, readdir } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import type { LLMResponse } from "@nexora/shared";
import type { LLMClient } from "../engine/api/types.js";
import { extractMemories, saveExtractedMemories } from "./extractor.js";

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function createMockClient(responseContent: string): LLMClient {
  return {
    provider: "mock",
    model: "mock-model",
    async chat(): Promise<LLMResponse> {
      return {
        content: responseContent,
        usage: { inputTokens: 100, outputTokens: 50 },
        model: "mock-model",
        finishReason: "end_turn",
      };
    },
  };
}

async function makeTmpDir(): Promise<string> {
  return mkdtemp(join(tmpdir(), "nexora-test-extractor-"));
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe("extractMemories", () => {
  test("extracts memories from conversation using LLM", async () => {
    const mockResponse = JSON.stringify([
      {
        filename: "user-prefers-typescript.md",
        name: "TypeScript Preference",
        description: "User prefers TypeScript over JavaScript",
        type: "preference",
        content: "The user strongly prefers TypeScript for all projects.",
      },
      {
        filename: "project-uses-bun.md",
        name: "Bun Runtime",
        description: "Current project uses Bun as runtime",
        type: "knowledge",
        content: "The project uses Bun runtime instead of Node.js.",
      },
    ]);

    const client = createMockClient(mockResponse);

    const messages = [
      { role: "user", content: "I always use TypeScript, never plain JS." },
      {
        role: "assistant",
        content: "Got it! I'll use TypeScript for everything.",
      },
      { role: "user", content: "Also, this project runs on Bun." },
    ];

    const result = await extractMemories(messages, client);

    expect(result).toHaveLength(2);
    expect(result[0].filename).toBe("user-prefers-typescript.md");
    expect(result[0].type).toBe("preference");
    expect(result[1].filename).toBe("project-uses-bun.md");
    expect(result[1].type).toBe("knowledge");
  });

  test("returns empty array when LLM finds nothing worth remembering", async () => {
    const client = createMockClient("[]");

    const messages = [
      { role: "user", content: "Hello" },
      { role: "assistant", content: "Hi there!" },
    ];

    const result = await extractMemories(messages, client);
    expect(result).toEqual([]);
  });

  test("returns empty array for empty messages", async () => {
    const client = createMockClient("[]");
    const result = await extractMemories([], client);
    expect(result).toEqual([]);
  });

  test("handles malformed LLM response gracefully", async () => {
    const client = createMockClient("this is not JSON at all");

    const messages = [
      { role: "user", content: "Something" },
      { role: "assistant", content: "Something else" },
    ];

    const result = await extractMemories(messages, client);
    expect(result).toEqual([]);
  });

  test("filters out invalid items from LLM response", async () => {
    const mockResponse = JSON.stringify([
      {
        filename: "valid.md",
        name: "Valid Memory",
        description: "A valid memory",
        type: "preference",
        content: "This is valid.",
      },
      {
        // missing required fields
        filename: "invalid.md",
        name: "Invalid",
      },
      {
        filename: "bad-type.md",
        name: "Bad Type",
        description: "Has bad type",
        type: "invalid_type",
        content: "Type is wrong.",
      },
    ]);

    const client = createMockClient(mockResponse);
    const messages = [{ role: "user", content: "Test" }];

    const result = await extractMemories(messages, client);
    expect(result).toHaveLength(1);
    expect(result[0].filename).toBe("valid.md");
  });
});

describe("saveExtractedMemories", () => {
  test("saves memories to correct directory with frontmatter", async () => {
    const tmpDir = await makeTmpDir();

    const memories = [
      {
        filename: "pref-dark-mode.md",
        name: "Dark Mode",
        description: "User prefers dark mode",
        type: "preference" as const,
        content: "The user prefers dark mode in all applications.",
      },
    ];

    const paths = await saveExtractedMemories(memories, tmpDir, {
      kind: "global",
    });

    expect(paths).toHaveLength(1);
    expect(paths[0]).toContain("pref-dark-mode.md");

    const content = await readFile(paths[0], "utf-8");
    expect(content).toContain("name: Dark Mode");
    expect(content).toContain("type: preference");
    expect(content).toContain(
      "The user prefers dark mode in all applications.",
    );

    await rm(tmpDir, { recursive: true, force: true });
  });

  test("saves to project subdirectory when scope is project", async () => {
    const tmpDir = await makeTmpDir();

    const memories = [
      {
        filename: "tech-stack.md",
        name: "Tech Stack",
        description: "Project tech stack",
        type: "knowledge" as const,
        content: "Uses React and TypeScript.",
      },
    ];

    const paths = await saveExtractedMemories(memories, tmpDir, {
      kind: "project",
      scopeId: "my-project",
    });

    expect(paths).toHaveLength(1);
    expect(paths[0]).toContain("projects");
    expect(paths[0]).toContain("my-project");

    await rm(tmpDir, { recursive: true, force: true });
  });

  test("returns empty array for empty memories", async () => {
    const tmpDir = await makeTmpDir();
    const paths = await saveExtractedMemories([], tmpDir, { kind: "global" });
    expect(paths).toEqual([]);
    await rm(tmpDir, { recursive: true, force: true });
  });

  test("saves multiple memories", async () => {
    const tmpDir = await makeTmpDir();

    const memories = [
      {
        filename: "mem1.md",
        name: "Memory 1",
        description: "First memory",
        type: "preference" as const,
        content: "Content 1",
      },
      {
        filename: "mem2.md",
        name: "Memory 2",
        description: "Second memory",
        type: "experience" as const,
        content: "Content 2",
      },
    ];

    const paths = await saveExtractedMemories(memories, tmpDir, {
      kind: "global",
    });

    expect(paths).toHaveLength(2);

    const files = await readdir(tmpDir);
    expect(files).toContain("mem1.md");
    expect(files).toContain("mem2.md");

    await rm(tmpDir, { recursive: true, force: true });
  });
});
