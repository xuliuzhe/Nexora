import { describe, expect, it, beforeEach } from "bun:test"
import { TodoStore, type TodoItem } from "./todoStore.js"

describe("TodoStore", () => {
  let store: TodoStore

  beforeEach(() => {
    store = new TodoStore()
  })

  // ---------------------------------------------------------------------------
  // Basic operations
  // ---------------------------------------------------------------------------

  describe("add", () => {
    it("adds a new todo item", () => {
      const result = store.add("1", "First task")
      expect(result).toHaveLength(1)
      expect(result[0]).toEqual({
        id: "1",
        content: "First task",
        status: "pending",
      })
    })

    it("ignores duplicate IDs", () => {
      store.add("1", "First task")
      const result = store.add("1", "Duplicate task")
      expect(result).toHaveLength(1)
      expect(result[0].content).toBe("First task")
    })
  })

  describe("read", () => {
    it("returns empty array initially", () => {
      expect(store.read()).toEqual([])
    })

    it("returns copy of items", () => {
      store.add("1", "Task")
      const result = store.read()
      result.push({ id: "2", content: "Injected", status: "pending" })
      expect(store.read()).toHaveLength(1)
    })
  })

  describe("updateStatus", () => {
    it("updates item status", () => {
      store.add("1", "Task")
      const result = store.updateStatus("1", "in_progress")
      expect(result[0].status).toBe("in_progress")
    })

    it("throws for non-existent ID", () => {
      expect(() => store.updateStatus("999", "completed")).toThrow(
        "Todo item '999' not found",
      )
    })

    it("demotes other in_progress items when setting new one", () => {
      store.add("1", "First")
      store.add("2", "Second")
      store.updateStatus("1", "in_progress")
      store.updateStatus("2", "in_progress")

      const result = store.read()
      expect(result.find((i) => i.id === "1")?.status).toBe("pending")
      expect(result.find((i) => i.id === "2")?.status).toBe("in_progress")
    })
  })

  describe("remove", () => {
    it("removes existing item", () => {
      store.add("1", "Task")
      const result = store.remove("1")
      expect(result).toEqual([])
    })

    it("is idempotent for non-existent ID", () => {
      store.add("1", "Task")
      store.remove("999")
      expect(store.read()).toHaveLength(1)
    })
  })

  // ---------------------------------------------------------------------------
  // Write operations
  // ---------------------------------------------------------------------------

  describe("write", () => {
    it("replaces entire list when merge=false", () => {
      store.add("1", "Old task")
      const items: TodoItem[] = [
        { id: "2", content: "New task", status: "pending" },
      ]
      const result = store.write(items, false)
      expect(result).toHaveLength(1)
      expect(result[0].id).toBe("2")
    })

    it("merges items when merge=true", () => {
      store.add("1", "Existing")
      const items: TodoItem[] = [
        { id: "1", content: "Updated", status: "completed" },
        { id: "2", content: "New", status: "pending" },
      ]
      const result = store.write(items, true)
      expect(result).toHaveLength(2)
      expect(result.find((i) => i.id === "1")?.content).toBe("Updated")
      expect(result.find((i) => i.id === "1")?.status).toBe("completed")
    })

    it("deduplicates items with same ID", () => {
      const items: TodoItem[] = [
        { id: "1", content: "First", status: "pending" },
        { id: "1", content: "Second", status: "completed" },
      ]
      const result = store.write(items, false)
      expect(result).toHaveLength(1)
      expect(result[0].content).toBe("First") // First one wins
    })

    it("enforces single in_progress during write", () => {
      const items: TodoItem[] = [
        { id: "1", content: "First", status: "in_progress" },
        { id: "2", content: "Second", status: "in_progress" },
      ]
      const result = store.write(items, false)
      const inProgress = result.filter((i) => i.status === "in_progress")
      expect(inProgress).toHaveLength(1)
      expect(inProgress[0].id).toBe("1") // First one keeps in_progress
    })
  })

  // ---------------------------------------------------------------------------
  // getCounts
  // ---------------------------------------------------------------------------

  describe("getCounts", () => {
    it("returns zeros for empty store", () => {
      expect(store.getCounts()).toEqual({
        pending: 0,
        in_progress: 0,
        completed: 0,
        cancelled: 0,
      })
    })

    it("counts items by status", () => {
      store.write([
        { id: "1", content: "A", status: "pending" },
        { id: "2", content: "B", status: "pending" },
        { id: "3", content: "C", status: "in_progress" },
        { id: "4", content: "D", status: "completed" },
      ])
      expect(store.getCounts()).toEqual({
        pending: 2,
        in_progress: 1,
        completed: 1,
        cancelled: 0,
      })
    })
  })

  // ---------------------------------------------------------------------------
  // formatForInjection
  // ---------------------------------------------------------------------------

  describe("formatForInjection", () => {
    it("returns null for empty store", () => {
      expect(store.formatForInjection()).toBeNull()
    })

    it("returns null when only completed/cancelled items", () => {
      store.write([
        { id: "1", content: "Done", status: "completed" },
        { id: "2", content: "Cancelled", status: "cancelled" },
      ])
      expect(store.formatForInjection()).toBeNull()
    })

    it("formats active items for injection", () => {
      store.write([
        { id: "1", content: "First task", status: "pending" },
        { id: "2", content: "Working on this", status: "in_progress" },
        { id: "3", content: "Done", status: "completed" },
      ])
      const result = store.formatForInjection()
      expect(result).toContain("[当前待办事项]")
      expect(result).toContain("○ [1] First task")
      expect(result).toContain("▶ [2] Working on this")
      expect(result).not.toContain("Done")
    })
  })

  // ---------------------------------------------------------------------------
  // clear
  // ---------------------------------------------------------------------------

  describe("clear", () => {
    it("removes all items", () => {
      store.add("1", "Task")
      store.add("2", "Another")
      store.clear()
      expect(store.read()).toEqual([])
    })
  })

  // ---------------------------------------------------------------------------
  // Edge cases
  // ---------------------------------------------------------------------------

  describe("edge cases", () => {
    it("normalizes invalid status to pending", () => {
      const items = [{ id: "1", content: "Task", status: "invalid" as any }]
      const result = store.write(items)
      expect(result[0].status).toBe("pending")
    })

    it("converts non-string IDs to strings", () => {
      const items = [{ id: 123 as any, content: "Task", status: "pending" as const }]
      const result = store.write(items)
      expect(result[0].id).toBe("123")
    })
  })
})
