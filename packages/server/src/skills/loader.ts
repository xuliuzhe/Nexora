import { readdir, readFile, stat, writeFile, mkdir, rm } from "node:fs/promises"
import { join, dirname, relative, basename } from "node:path"
import { parse as parseYaml } from "yaml"
import { SkillFrontmatterSchema } from "@nexora/shared"
import type { SkillIndexEntry, SkillFull } from "@nexora/shared"
import { getSkillsDir } from "../storage/paths.js"

// ---------------------------------------------------------------------------
// YAML Frontmatter Parser
// ---------------------------------------------------------------------------

interface ParsedSkill {
  frontmatter: Record<string, unknown>
  content: string
}

function parseFrontmatter(raw: string): ParsedSkill {
  if (!raw.startsWith("---")) {
    return { frontmatter: {}, content: raw }
  }
  const endIdx = raw.indexOf("\n---", 3)
  if (endIdx === -1) {
    return { frontmatter: {}, content: raw }
  }
  const yamlBlock = raw.slice(4, endIdx)
  const content = raw.slice(endIdx + 4).trim()
  try {
    const frontmatter = parseYaml(yamlBlock) ?? {}
    return { frontmatter, content }
  } catch {
    return { frontmatter: {}, content: raw }
  }
}

// ---------------------------------------------------------------------------
// Directory Scanner
// ---------------------------------------------------------------------------

async function isDirectory(path: string): Promise<boolean> {
  try {
    const s = await stat(path)
    return s.isDirectory()
  } catch {
    return false
  }
}

async function fileExists(path: string): Promise<boolean> {
  try {
    await stat(path)
    return true
  } catch {
    return false
  }
}

// ---------------------------------------------------------------------------
// Skills Loader
// ---------------------------------------------------------------------------

/**
 * Scan skills directory and return index entries (name + description only).
 * Progressive disclosure Level 0: minimal metadata for system prompt injection.
 */
export async function listSkills(): Promise<SkillIndexEntry[]> {
  const skillsDir = getSkillsDir()
  const entries: SkillIndexEntry[] = []

  if (!(await isDirectory(skillsDir))) {
    return entries
  }

  // Scan category directories
  const categories = await readdir(skillsDir)
  for (const category of categories) {
    const categoryPath = join(skillsDir, category)
    if (!(await isDirectory(categoryPath))) continue

    // Scan skill directories within category
    const skillDirs = await readdir(categoryPath)
    for (const skillDir of skillDirs) {
      const skillPath = join(categoryPath, skillDir)
      if (!(await isDirectory(skillPath))) continue

      const skillMdPath = join(skillPath, "SKILL.md")
      if (!(await fileExists(skillMdPath))) continue

      try {
        const raw = await readFile(skillMdPath, "utf-8")
        const { frontmatter } = parseFrontmatter(raw)
        const parsed = SkillFrontmatterSchema.safeParse(frontmatter)

        if (parsed.success) {
          entries.push({
            name: parsed.data.name,
            description: parsed.data.description,
            category,
            tags: parsed.data.tags,
            path: skillPath,
          })
        } else {
          // Fallback: use directory name
          entries.push({
            name: skillDir,
            description: `Skill: ${skillDir}`,
            category,
            tags: [],
            path: skillPath,
          })
        }
      } catch (err) {
        console.error(`[skills] Failed to load ${skillMdPath}:`, err)
      }
    }
  }

  return entries
}

/**
 * Load full skill content including references list.
 * Progressive disclosure Level 1: complete SKILL.md content.
 */
export async function viewSkill(name: string): Promise<SkillFull | null> {
  const skillsDir = getSkillsDir()
  const index = await listSkills()
  const entry = index.find((e) => e.name === name)

  if (!entry) return null

  const skillMdPath = join(entry.path, "SKILL.md")
  const raw = await readFile(skillMdPath, "utf-8")
  const { frontmatter, content } = parseFrontmatter(raw)
  const parsed = SkillFrontmatterSchema.safeParse(frontmatter)

  // List reference files
  const refsPath = join(entry.path, "references")
  let references: string[] = []
  if (await isDirectory(refsPath)) {
    const files = await readdir(refsPath)
    references = files.filter((f) => f.endsWith(".md"))
  }

  return {
    name: parsed.success ? parsed.data.name : name,
    description: parsed.success ? parsed.data.description : "",
    version: parsed.success ? parsed.data.version : undefined,
    category: entry.category,
    tags: parsed.success ? parsed.data.tags : [],
    path: entry.path,
    content,
    references,
  }
}

/**
 * Load a specific reference file from a skill.
 * Progressive disclosure Level 2: linked reference content.
 */
export async function viewSkillReference(
  name: string,
  refPath: string,
): Promise<string | null> {
  const skill = await viewSkill(name)
  if (!skill) return null

  // Prevent path traversal
  const normalized = refPath.replace(/\.\./g, "").replace(/^\//, "")
  const fullPath = join(skill.path, normalized)

  // Ensure path is within skill directory
  if (!fullPath.startsWith(skill.path)) {
    return null
  }

  if (!(await fileExists(fullPath))) return null

  return readFile(fullPath, "utf-8")
}

// ---------------------------------------------------------------------------
// Skills Management (Agent-driven CRUD)
// ---------------------------------------------------------------------------

export interface SkillManageResult {
  success: boolean
  message: string
  error?: string
}

/**
 * Create a new skill.
 */
export async function createSkill(
  name: string,
  content: string,
  category = "custom",
): Promise<SkillManageResult> {
  const skillsDir = getSkillsDir()

  // Validate name
  if (!/^[a-z][a-z0-9-]*$/.test(name)) {
    return {
      success: false,
      message: "",
      error: "Skill name must be lowercase letters, digits, and hyphens only",
    }
  }

  // Check if exists
  const index = await listSkills()
  if (index.some((e) => e.name === name)) {
    return {
      success: false,
      message: "",
      error: `Skill '${name}' already exists`,
    }
  }

  const skillPath = join(skillsDir, category, name)
  const skillMdPath = join(skillPath, "SKILL.md")

  try {
    await mkdir(skillPath, { recursive: true })
    await writeFile(skillMdPath, content, "utf-8")
    return { success: true, message: `Created skill '${name}' at ${skillPath}` }
  } catch (err) {
    return {
      success: false,
      message: "",
      error: `Failed to create skill: ${err}`,
    }
  }
}

/**
 * Update an existing skill (patch or full replacement).
 */
export async function updateSkill(
  name: string,
  oldText: string,
  newText: string,
): Promise<SkillManageResult> {
  const skill = await viewSkill(name)
  if (!skill) {
    return { success: false, message: "", error: `Skill '${name}' not found` }
  }

  const skillMdPath = join(skill.path, "SKILL.md")
  const raw = await readFile(skillMdPath, "utf-8")

  if (!raw.includes(oldText)) {
    return {
      success: false,
      message: "",
      error: `Could not find text to replace in skill '${name}'`,
    }
  }

  const updated = raw.replace(oldText, newText)

  try {
    await writeFile(skillMdPath, updated, "utf-8")
    return { success: true, message: `Updated skill '${name}'` }
  } catch (err) {
    return {
      success: false,
      message: "",
      error: `Failed to update skill: ${err}`,
    }
  }
}

/**
 * Delete a skill.
 */
export async function deleteSkill(name: string): Promise<SkillManageResult> {
  const skill = await viewSkill(name)
  if (!skill) {
    return { success: false, message: "", error: `Skill '${name}' not found` }
  }

  try {
    await rm(skill.path, { recursive: true, force: true })
    return { success: true, message: `Deleted skill '${name}'` }
  } catch (err) {
    return {
      success: false,
      message: "",
      error: `Failed to delete skill: ${err}`,
    }
  }
}

// ---------------------------------------------------------------------------
// System Prompt Builder
// ---------------------------------------------------------------------------

/**
 * Build skills index block for system prompt injection.
 * Token-efficient: only name + short description.
 */
export async function buildSkillsPromptBlock(): Promise<string> {
  const skills = await listSkills()
  if (skills.length === 0) return ""

  const lines = [
    "## Available Skills",
    "(Use skill_view tool to load full content when needed)",
    "",
  ]

  // Group by category
  const byCategory = new Map<string, SkillIndexEntry[]>()
  for (const skill of skills) {
    const cat = skill.category ?? "other"
    if (!byCategory.has(cat)) byCategory.set(cat, [])
    byCategory.get(cat)!.push(skill)
  }

  for (const [category, entries] of byCategory) {
    lines.push(`### ${category}`)
    for (const entry of entries) {
      // Truncate description to ~80 chars for token efficiency
      const desc =
        entry.description.length > 80
          ? `${entry.description.slice(0, 77)}...`
          : entry.description
      lines.push(`- **${entry.name}**: ${desc}`)
    }
    lines.push("")
  }

  return lines.join("\n")
}
