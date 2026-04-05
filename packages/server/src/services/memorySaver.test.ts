import { readFile } from "node:fs/promises"
import { mkdtemp } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { afterAll, beforeAll, describe, expect, it } from "bun:test"
import { COMPRESS_THRESHOLD, appendMemory, getMemoryLineCount } from "./memorySaver"

// ---------------------------------------------------------------------------
// Temp directory setup
// ---------------------------------------------------------------------------

let tmpDir: string

beforeAll(async () => {
  tmpDir = await mkdtemp(join(tmpdir(), "nexora-memory-test-"))
})

afterAll(async () => {
  // Clean up temp directory
  const { rm } = await import("node:fs/promises")
  await rm(tmpDir, { recursive: true, force: true })
})

// ---------------------------------------------------------------------------
// appendMemory
// ---------------------------------------------------------------------------

describe("appendMemory", () => {
  it("does nothing when learnings is empty", async () => {
    const agentsDir = join(tmpDir, "empty-test")
    await appendMemory(agentsDir, "my-agent", "Task X", [])
    // File should not exist
    const count = await getMemoryLineCount(agentsDir, "my-agent")
    expect(count).toBe(0)
  })

  it("creates MEMORY.md with header when file doesn't exist", async () => {
    const agentsDir = join(tmpDir, "create-test")
    await appendMemory(agentsDir, "agent-a", "First Task", ["learned a"])

    const filePath = join(agentsDir, "agent-a", "memory", "MEMORY.md")
    const content = await readFile(filePath, "utf-8")

    expect(content).toContain("# Memory")
    expect(content).toContain("First Task")
    expect(content).toContain("- learned a")
  })

  it("appends to existing MEMORY.md without overwriting header", async () => {
    const agentsDir = join(tmpDir, "append-test")

    await appendMemory(agentsDir, "agent-b", "Task 1", ["first learning"])
    await appendMemory(agentsDir, "agent-b", "Task 2", ["second learning"])

    const filePath = join(agentsDir, "agent-b", "memory", "MEMORY.md")
    const content = await readFile(filePath, "utf-8")

    expect(content).toContain("# Memory")
    expect(content).toContain("first learning")
    expect(content).toContain("second learning")
    expect(content).toContain("Task 1")
    expect(content).toContain("Task 2")
  })

  it("creates missing parent directories", async () => {
    const agentsDir = join(tmpDir, "deep", "nested", "agents")
    await appendMemory(agentsDir, "deep-agent", "Deep Task", ["deep insight"])

    const filePath = join(agentsDir, "deep-agent", "memory", "MEMORY.md")
    const content = await readFile(filePath, "utf-8")
    expect(content).toContain("deep insight")
  })

  it("formats multiple learnings as bullet list", async () => {
    const agentsDir = join(tmpDir, "bullets-test")
    await appendMemory(agentsDir, "agent-c", "Multi Task", ["point one", "point two", "point three"])

    const filePath = join(agentsDir, "agent-c", "memory", "MEMORY.md")
    const content = await readFile(filePath, "utf-8")

    expect(content).toContain("- point one")
    expect(content).toContain("- point two")
    expect(content).toContain("- point three")
  })

  it("includes date in section header", async () => {
    const agentsDir = join(tmpDir, "date-test")
    await appendMemory(agentsDir, "agent-d", "Dated Task", ["something"])

    const filePath = join(agentsDir, "agent-d", "memory", "MEMORY.md")
    const content = await readFile(filePath, "utf-8")

    // Date in YYYY-MM-DD format
    expect(content).toMatch(/## \d{4}-\d{2}-\d{2} Dated Task/)
  })
})

// ---------------------------------------------------------------------------
// getMemoryLineCount
// ---------------------------------------------------------------------------

describe("getMemoryLineCount", () => {
  it("returns 0 for non-existent file", async () => {
    const count = await getMemoryLineCount(join(tmpDir, "nonexistent"), "ghost-agent")
    expect(count).toBe(0)
  })

  it("returns correct line count for written file", async () => {
    const agentsDir = join(tmpDir, "linecount-test")
    await appendMemory(agentsDir, "counter-agent", "Task", ["line 1", "line 2"])

    const count = await getMemoryLineCount(agentsDir, "counter-agent")
    expect(count).toBeGreaterThan(0)
  })

  it("line count increases after second append", async () => {
    const agentsDir = join(tmpDir, "linecount-grow")
    await appendMemory(agentsDir, "growing-agent", "Task 1", ["first"])
    const count1 = await getMemoryLineCount(agentsDir, "growing-agent")

    await appendMemory(agentsDir, "growing-agent", "Task 2", ["second", "third"])
    const count2 = await getMemoryLineCount(agentsDir, "growing-agent")

    expect(count2).toBeGreaterThan(count1)
  })
})

// ---------------------------------------------------------------------------
// COMPRESS_THRESHOLD
// ---------------------------------------------------------------------------

describe("COMPRESS_THRESHOLD", () => {
  it("is 180", () => {
    expect(COMPRESS_THRESHOLD).toBe(180)
  })
})
