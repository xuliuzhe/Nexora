import { readFile, writeFile } from "node:fs/promises"
import { mkdir } from "node:fs/promises"
import { join } from "node:path"
import { withFileLock } from "../storage/lock"

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

export const COMPRESS_THRESHOLD = 180

const MEMORY_DIR = "memory"
const MEMORY_FILE = "MEMORY.md"
const MEMORY_HEADER = "# Memory\n"

// ---------------------------------------------------------------------------
// Helper
// ---------------------------------------------------------------------------

function memoryFilePath(agentsDir: string, agentName: string): string {
  return join(agentsDir, agentName, MEMORY_DIR, MEMORY_FILE)
}

function formatEntry(taskTitle: string, learnings: string[]): string {
  const date = new Date().toISOString().slice(0, 10)
  const items = learnings.map((l) => `- ${l}`).join("\n")
  return `\n## ${date} ${taskTitle}\n${items}\n`
}

// ---------------------------------------------------------------------------
// appendMemory
// ---------------------------------------------------------------------------

/**
 * Appends agent learnings to agents/{name}/memory/MEMORY.md.
 * Creates the file and directory if they don't exist.
 * Uses withFileLock for concurrent safety.
 */
export async function appendMemory(
  agentsDir: string,
  agentName: string,
  taskTitle: string,
  learnings: string[],
): Promise<void> {
  if (learnings.length === 0) return

  const filePath = memoryFilePath(agentsDir, agentName)
  const dirPath = join(agentsDir, agentName, MEMORY_DIR)

  await withFileLock(filePath, async () => {
    // Ensure directory exists
    await mkdir(dirPath, { recursive: true })

    // Read existing content or start fresh
    let existing = ""
    try {
      existing = await readFile(filePath, "utf-8")
    } catch {
      existing = MEMORY_HEADER
    }

    const entry = formatEntry(taskTitle, learnings)
    await writeFile(filePath, existing + entry, "utf-8")
  })
}

// ---------------------------------------------------------------------------
// getMemoryLineCount
// ---------------------------------------------------------------------------

/**
 * Returns the number of lines in agents/{name}/memory/MEMORY.md.
 * Returns 0 if the file doesn't exist.
 */
export async function getMemoryLineCount(agentsDir: string, agentName: string): Promise<number> {
  const filePath = memoryFilePath(agentsDir, agentName)
  try {
    const content = await readFile(filePath, "utf-8")
    return content.split("\n").length
  } catch {
    return 0
  }
}
