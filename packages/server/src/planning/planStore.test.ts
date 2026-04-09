import { describe, expect, it, beforeEach, afterAll } from "bun:test"
import { mkdtemp, rm } from "node:fs/promises"
import { join } from "node:path"
import { tmpdir } from "node:os"
import { PlanStore } from "./planStore.js"

describe("PlanStore", () => {
  let tempDir: string
  let store: PlanStore

  beforeEach(async () => {
    tempDir = await mkdtemp(join(tmpdir(), "plan-store-test-"))
    store = new PlanStore(tempDir)
  })

  afterAll(async () => {
    // Clean up temp directories
    try {
      await rm(tempDir, { recursive: true, force: true })
    } catch {
      // Ignore cleanup errors
    }
  })

  describe("save", () => {
    it("saves a plan with generated slug", async () => {
      const plan = await store.save({
        title: "Email Verification Feature",
        content: "# Implementation Plan\n\nDetails here...",
      })

      expect(plan.title).toBe("Email Verification Feature")
      expect(plan.slug).toBe("email-verification-feature")
      expect(plan.content).toBe("# Implementation Plan\n\nDetails here...")
      expect(plan.id).toMatch(/^\d{4}-\d{2}-\d{2}_\d{6}/)
      expect(plan.filePath).toContain(tempDir)
    })

    it("saves a plan with custom slug", async () => {
      const plan = await store.save({
        title: "My Feature",
        content: "Content",
        slug: "custom-slug",
      })

      expect(plan.slug).toBe("custom-slug")
      expect(plan.id).toContain("custom-slug")
    })

    it("handles Chinese titles", async () => {
      const plan = await store.save({
        title: "邮箱验证功能",
        content: "实现细节",
      })

      expect(plan.title).toBe("邮箱验证功能")
      expect(plan.slug).toBe("邮箱验证功能")
    })

    it("escapes quotes in title", async () => {
      const plan = await store.save({
        title: 'Feature with "quotes"',
        content: "Content",
      })

      expect(plan.title).toBe('Feature with "quotes"')
    })
  })

  describe("list", () => {
    it("returns empty array when no plans", async () => {
      const plans = await store.list()
      expect(plans).toEqual([])
    })

    it("lists plans in reverse chronological order", async () => {
      await store.save({ title: "First", content: "1" })
      await new Promise((r) => setTimeout(r, 10)) // Ensure different timestamps
      await store.save({ title: "Second", content: "2" })

      const plans = await store.list()
      expect(plans).toHaveLength(2)
      expect(plans[0].title).toBe("Second")
      expect(plans[1].title).toBe("First")
    })
  })

  describe("get", () => {
    it("gets plan by ID", async () => {
      const saved = await store.save({
        title: "Test Plan",
        content: "Content",
      })

      const retrieved = await store.get(saved.id)
      expect(retrieved).not.toBeNull()
      expect(retrieved?.title).toBe("Test Plan")
      expect(retrieved?.content).toBe("Content")
    })

    it("gets plan by slug", async () => {
      await store.save({
        title: "Test Plan",
        content: "Content",
        slug: "my-slug",
      })

      const retrieved = await store.get("my-slug")
      expect(retrieved).not.toBeNull()
      expect(retrieved?.title).toBe("Test Plan")
    })

    it("returns null for non-existent plan", async () => {
      const plan = await store.get("non-existent")
      expect(plan).toBeNull()
    })
  })

  describe("slugify", () => {
    it("handles special characters", async () => {
      const plan = await store.save({
        title: "Feature: Add @mentions & #tags!",
        content: "Content",
      })

      expect(plan.slug).toBe("feature-add-mentions-tags")
    })

    it("truncates long titles", async () => {
      const longTitle = "A".repeat(100)
      const plan = await store.save({
        title: longTitle,
        content: "Content",
      })

      expect(plan.slug.length).toBeLessThanOrEqual(50)
    })

    it("provides default slug for empty title", async () => {
      const plan = await store.save({
        title: "!!!",
        content: "Content",
      })

      expect(plan.slug).toBe("plan")
    })
  })
})
