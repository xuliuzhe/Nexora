import { mkdir, writeFile, readFile, readdir } from "node:fs/promises"
import { join } from "node:path"

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface Plan {
  id: string
  slug: string
  title: string
  content: string
  createdAt: string
  filePath: string
}

export interface CreatePlanInput {
  title: string
  content: string
  slug?: string
}

// ---------------------------------------------------------------------------
// PlanStore
// ---------------------------------------------------------------------------

/**
 * PlanStore - Manages plan documents saved during planning mode.
 *
 * Plans are stored as Markdown files in .nexora/plans/ with format:
 * YYYY-MM-DD_HHMMSS-{slug}.md
 */
export class PlanStore {
  constructor(private readonly plansDir: string) {}

  /**
   * Save a new plan.
   */
  async save(input: CreatePlanInput): Promise<Plan> {
    await mkdir(this.plansDir, { recursive: true })

    const now = new Date()
    const timestamp = this.formatTimestamp(now)
    const slug = input.slug ?? this.slugify(input.title)
    const id = `${timestamp}-${slug}`
    const filename = `${id}.md`
    const filePath = join(this.plansDir, filename)

    // Build content with frontmatter
    const content = [
      "---",
      `title: "${input.title.replace(/"/g, '\\"')}"`,
      `created: "${now.toISOString()}"`,
      `slug: "${slug}"`,
      "---",
      "",
      input.content,
    ].join("\n")

    await writeFile(filePath, content, "utf-8")

    return {
      id,
      slug,
      title: input.title,
      content: input.content,
      createdAt: now.toISOString(),
      filePath,
    }
  }

  /**
   * List all plans (most recent first).
   */
  async list(): Promise<Plan[]> {
    try {
      const files = await readdir(this.plansDir)
      const mdFiles = files.filter((f) => f.endsWith(".md")).sort().reverse()

      const plans: Plan[] = []
      for (const file of mdFiles) {
        const plan = await this.loadPlan(file)
        if (plan) plans.push(plan)
      }
      return plans
    } catch {
      return []
    }
  }

  /**
   * Get a plan by ID or slug.
   */
  async get(idOrSlug: string): Promise<Plan | null> {
    const plans = await this.list()
    return (
      plans.find((p) => p.id === idOrSlug || p.slug === idOrSlug) ?? null
    )
  }

  // ---------------------------------------------------------------------------
  // Private helpers
  // ---------------------------------------------------------------------------

  private async loadPlan(filename: string): Promise<Plan | null> {
    try {
      const filePath = join(this.plansDir, filename)
      const raw = await readFile(filePath, "utf-8")

      // Parse frontmatter
      const fmMatch = raw.match(/^---\n([\s\S]*?)\n---\n([\s\S]*)$/)
      if (!fmMatch) return null

      const frontmatter = fmMatch[1]
      const content = fmMatch[2].trim()

      const titleMatch = frontmatter.match(/title:\s*"([^"]*)"/)
      const createdMatch = frontmatter.match(/created:\s*"([^"]*)"/)
      const slugMatch = frontmatter.match(/slug:\s*"([^"]*)"/)

      const id = filename.replace(/\.md$/, "")
      const slug = slugMatch?.[1] ?? id

      return {
        id,
        slug,
        title: titleMatch?.[1] ?? id,
        content,
        createdAt: createdMatch?.[1] ?? new Date().toISOString(),
        filePath,
      }
    } catch {
      return null
    }
  }

  private formatTimestamp(date: Date): string {
    const pad = (n: number) => String(n).padStart(2, "0")
    return [
      date.getFullYear(),
      pad(date.getMonth() + 1),
      pad(date.getDate()),
    ].join("-") + "_" + [
      pad(date.getHours()),
      pad(date.getMinutes()),
      pad(date.getSeconds()),
    ].join("")
  }

  private slugify(text: string): string {
    return text
      .toLowerCase()
      .replace(/[^\w\u4e00-\u9fff]+/g, "-") // Replace non-word chars with -
      .replace(/^-+|-+$/g, "") // Trim leading/trailing -
      .slice(0, 50) // Limit length
      || "plan"
  }
}
