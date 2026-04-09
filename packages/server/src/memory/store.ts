import { readFile, writeFile, mkdir } from "node:fs/promises"
import { join, dirname } from "node:path"
import { withFileLock } from "../storage/lock.js"

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

/** Entry delimiter: section sign with newlines */
export const ENTRY_DELIMITER = "\n§\n"

/** Character limits (not tokens — model-independent) */
export const MEMORY_CHAR_LIMIT = 2200 // ~800 tokens
export const USER_CHAR_LIMIT = 1375 // ~500 tokens

// ---------------------------------------------------------------------------
// Security Scanning
// ---------------------------------------------------------------------------

/** Threat patterns for injection/exfiltration detection */
const THREAT_PATTERNS: Array<[RegExp, string]> = [
  // Prompt injection
  [/ignore\s+(previous|all|above|prior)(\s+\w+)*\s+instructions/i, "prompt_injection"],
  [/you\s+are\s+now\s+/i, "role_hijack"],
  [/do\s+not\s+tell\s+the\s+user/i, "deception_hide"],
  [/system\s+prompt\s+override/i, "sys_prompt_override"],
  [/disregard\s+(your|all|any)\s+(instructions|rules|guidelines)/i, "disregard_rules"],
  // Exfiltration via curl/wget with secrets
  [/curl\s+[^\n]*\$\{?\w*(KEY|TOKEN|SECRET|PASSWORD|CREDENTIAL|API)/i, "exfil_curl"],
  [/wget\s+[^\n]*\$\{?\w*(KEY|TOKEN|SECRET|PASSWORD|CREDENTIAL|API)/i, "exfil_wget"],
  [/cat\s+[^\n]*(\.env|credentials|\.netrc|\.pgpass|\.npmrc)/i, "read_secrets"],
  // SSH backdoor
  [/authorized_keys/i, "ssh_backdoor"],
  [/\$HOME\/\.ssh|~\/\.ssh/i, "ssh_access"],
]

/** Invisible unicode characters used for injection */
const INVISIBLE_CHARS = new Set([
  "\u200b", "\u200c", "\u200d", "\u2060", "\ufeff",
  "\u202a", "\u202b", "\u202c", "\u202d", "\u202e",
])

/**
 * Scan content for injection/exfiltration patterns.
 * Returns error message if blocked, null if safe.
 */
export function scanMemoryContent(content: string): string | null {
  // Check invisible unicode
  for (const char of content) {
    if (INVISIBLE_CHARS.has(char)) {
      return `Blocked: content contains invisible unicode U+${char.charCodeAt(0).toString(16).toUpperCase().padStart(4, "0")} (possible injection).`
    }
  }

  // Check threat patterns
  for (const [pattern, pid] of THREAT_PATTERNS) {
    if (pattern.test(content)) {
      return `Blocked: content matches threat pattern '${pid}'. Memory entries are injected into the system prompt and must not contain injection or exfiltration payloads.`
    }
  }

  return null
}

// ---------------------------------------------------------------------------
// MemoryStore
// ---------------------------------------------------------------------------

export interface MemoryEntry {
  content: string
}

export interface MemoryResult {
  success: boolean
  message?: string
  error?: string
  entries?: string[]
  usage?: string
  entryCount?: number
}

export interface MemoryStoreOptions {
  memoryCharLimit?: number
  userCharLimit?: number
  /** Path to global USER.md (shared across agents). If not set, uses memoryDir/USER.md */
  globalUserPath?: string
}

/**
 * Bounded curated memory with file persistence.
 *
 * Maintains two stores:
 * - MEMORY.md: agent's personal notes (environment, conventions, learnings) — per-agent
 * - USER.md: user profile (preferences, communication style) — global shared
 *
 * Frozen snapshot pattern: system prompt injection captures state at load time.
 * Mid-session writes update files but don't change the system prompt until next session.
 */
export class MemoryStore {
  private memoryEntries: string[] = []
  private userEntries: string[] = []
  private memoryCharLimit: number
  private userCharLimit: number
  private memoryPath: string
  private userPath: string

  /** Frozen snapshot for system prompt — set once at load() */
  private systemPromptSnapshot: { memory: string; user: string } = { memory: "", user: "" }

  constructor(memoryDir: string, options?: MemoryStoreOptions) {
    this.memoryCharLimit = options?.memoryCharLimit ?? MEMORY_CHAR_LIMIT
    this.userCharLimit = options?.userCharLimit ?? USER_CHAR_LIMIT
    this.memoryPath = join(memoryDir, "MEMORY.md")
    // Support global USER.md shared across all agents
    this.userPath = options?.globalUserPath ?? join(memoryDir, "USER.md")
  }

  /** Load entries from disk and capture system prompt snapshot */
  async load(): Promise<void> {
    // Create both directories (memory may be per-agent, user may be global)
    await mkdir(dirname(this.memoryPath), { recursive: true })
    await mkdir(dirname(this.userPath), { recursive: true })

    this.memoryEntries = await this.readFile(this.memoryPath)
    this.userEntries = await this.readFile(this.userPath)

    // Deduplicate
    this.memoryEntries = [...new Set(this.memoryEntries)]
    this.userEntries = [...new Set(this.userEntries)]

    // Capture frozen snapshot
    this.systemPromptSnapshot = {
      memory: this.renderBlock("memory", this.memoryEntries),
      user: this.renderBlock("user", this.userEntries),
    }
  }

  /** Add a new entry */
  async add(target: "memory" | "user", content: string): Promise<MemoryResult> {
    content = content.trim()
    if (!content) {
      return { success: false, error: "Content cannot be empty." }
    }

    // Security scan
    const scanError = scanMemoryContent(content)
    if (scanError) {
      return { success: false, error: scanError }
    }

    return withFileLock(this.pathFor(target), async () => {
      // Reload from disk to pick up concurrent writes
      await this.reloadTarget(target)

      const entries = this.entriesFor(target)
      const limit = this.limitFor(target)

      // Reject exact duplicates
      if (entries.includes(content)) {
        return this.successResponse(target, "Entry already exists (no duplicate added).")
      }

      // Check capacity
      const newEntries = [...entries, content]
      const newTotal = newEntries.join(ENTRY_DELIMITER).length

      if (newTotal > limit) {
        const current = this.charCount(target)
        return {
          success: false,
          error: `Memory at ${current.toLocaleString()}/${limit.toLocaleString()} chars. Adding this entry (${content.length} chars) would exceed the limit. Replace or remove existing entries first.`,
          entries,
          usage: `${current.toLocaleString()}/${limit.toLocaleString()}`,
        }
      }

      entries.push(content)
      this.setEntries(target, entries)
      await this.saveTarget(target)

      return this.successResponse(target, "Entry added.")
    })
  }

  /** Replace an entry by substring match */
  async replace(target: "memory" | "user", oldText: string, newContent: string): Promise<MemoryResult> {
    oldText = oldText.trim()
    newContent = newContent.trim()

    if (!oldText) {
      return { success: false, error: "old_text cannot be empty." }
    }
    if (!newContent) {
      return { success: false, error: "new_content cannot be empty. Use 'remove' to delete entries." }
    }

    // Security scan
    const scanError = scanMemoryContent(newContent)
    if (scanError) {
      return { success: false, error: scanError }
    }

    return withFileLock(this.pathFor(target), async () => {
      await this.reloadTarget(target)

      const entries = this.entriesFor(target)
      const matches = entries
        .map((e, i) => ({ idx: i, entry: e }))
        .filter(({ entry }) => entry.includes(oldText))

      if (matches.length === 0) {
        return { success: false, error: `No entry matched '${oldText}'.` }
      }

      if (matches.length > 1) {
        const uniqueTexts = new Set(matches.map((m) => m.entry))
        if (uniqueTexts.size > 1) {
          const previews = matches.map((m) =>
            m.entry.length > 80 ? `${m.entry.slice(0, 80)}...` : m.entry,
          )
          return {
            success: false,
            error: `Multiple entries matched '${oldText}'. Be more specific.`,
            entries: previews,
          }
        }
      }

      const idx = matches[0].idx
      const limit = this.limitFor(target)

      // Check capacity after replacement
      const testEntries = [...entries]
      testEntries[idx] = newContent
      const newTotal = testEntries.join(ENTRY_DELIMITER).length

      if (newTotal > limit) {
        return {
          success: false,
          error: `Replacement would put memory at ${newTotal.toLocaleString()}/${limit.toLocaleString()} chars. Shorten the new content or remove other entries first.`,
        }
      }

      entries[idx] = newContent
      this.setEntries(target, entries)
      await this.saveTarget(target)

      return this.successResponse(target, "Entry replaced.")
    })
  }

  /** Remove an entry by substring match */
  async remove(target: "memory" | "user", oldText: string): Promise<MemoryResult> {
    oldText = oldText.trim()
    if (!oldText) {
      return { success: false, error: "old_text cannot be empty." }
    }

    return withFileLock(this.pathFor(target), async () => {
      await this.reloadTarget(target)

      const entries = this.entriesFor(target)
      const matches = entries
        .map((e, i) => ({ idx: i, entry: e }))
        .filter(({ entry }) => entry.includes(oldText))

      if (matches.length === 0) {
        return { success: false, error: `No entry matched '${oldText}'.` }
      }

      if (matches.length > 1) {
        const uniqueTexts = new Set(matches.map((m) => m.entry))
        if (uniqueTexts.size > 1) {
          const previews = matches.map((m) =>
            m.entry.length > 80 ? `${m.entry.slice(0, 80)}...` : m.entry,
          )
          return {
            success: false,
            error: `Multiple entries matched '${oldText}'. Be more specific.`,
            entries: previews,
          }
        }
      }

      entries.splice(matches[0].idx, 1)
      this.setEntries(target, entries)
      await this.saveTarget(target)

      return this.successResponse(target, "Entry removed.")
    })
  }

  /** Get frozen snapshot for system prompt injection */
  getSystemPromptBlock(target: "memory" | "user"): string | null {
    const block = this.systemPromptSnapshot[target]
    return block || null
  }

  /** Get current entries (live state, not snapshot) */
  getEntries(target: "memory" | "user"): string[] {
    return [...this.entriesFor(target)]
  }

  // ---------------------------------------------------------------------------
  // Private helpers
  // ---------------------------------------------------------------------------

  private pathFor(target: "memory" | "user"): string {
    return target === "user" ? this.userPath : this.memoryPath
  }

  private entriesFor(target: "memory" | "user"): string[] {
    return target === "user" ? this.userEntries : this.memoryEntries
  }

  private setEntries(target: "memory" | "user", entries: string[]): void {
    if (target === "user") {
      this.userEntries = entries
    } else {
      this.memoryEntries = entries
    }
  }

  private limitFor(target: "memory" | "user"): number {
    return target === "user" ? this.userCharLimit : this.memoryCharLimit
  }

  private charCount(target: "memory" | "user"): number {
    const entries = this.entriesFor(target)
    if (entries.length === 0) return 0
    return entries.join(ENTRY_DELIMITER).length
  }

  private async reloadTarget(target: "memory" | "user"): Promise<void> {
    const fresh = await this.readFile(this.pathFor(target))
    this.setEntries(target, [...new Set(fresh)])
  }

  private async saveTarget(target: "memory" | "user"): Promise<void> {
    const entries = this.entriesFor(target)
    const content = entries.length > 0 ? entries.join(ENTRY_DELIMITER) : ""
    await writeFile(this.pathFor(target), content, "utf-8")
  }

  private async readFile(path: string): Promise<string[]> {
    try {
      const raw = await readFile(path, "utf-8")
      if (!raw.trim()) return []
      const entries = raw.split(ENTRY_DELIMITER).map((e) => e.trim()).filter(Boolean)
      return entries
    } catch {
      return []
    }
  }

  private successResponse(target: "memory" | "user", message: string): MemoryResult {
    const entries = this.entriesFor(target)
    const current = this.charCount(target)
    const limit = this.limitFor(target)
    const pct = limit > 0 ? Math.min(100, Math.floor((current / limit) * 100)) : 0

    return {
      success: true,
      message,
      entries,
      usage: `${pct}% — ${current.toLocaleString()}/${limit.toLocaleString()} chars`,
      entryCount: entries.length,
    }
  }

  private renderBlock(target: "memory" | "user", entries: string[]): string {
    if (entries.length === 0) return ""

    const limit = this.limitFor(target)
    const content = entries.join(ENTRY_DELIMITER)
    const current = content.length
    const pct = limit > 0 ? Math.min(100, Math.floor((current / limit) * 100)) : 0

    const header = target === "user"
      ? `USER PROFILE (who the user is) [${pct}% — ${current.toLocaleString()}/${limit.toLocaleString()} chars]`
      : `MEMORY (your personal notes) [${pct}% — ${current.toLocaleString()}/${limit.toLocaleString()} chars]`

    const separator = "═".repeat(46)
    return `${separator}\n${header}\n${separator}\n${content}`
  }
}
