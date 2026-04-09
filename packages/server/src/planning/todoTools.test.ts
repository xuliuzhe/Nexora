import { describe, expect, it, beforeEach } from "bun:test"
import { TodoStore } from "./todoStore.js"
import { executeTodoTool, type TodoToolInput } from "./todoTools.js"

describe("executeTodoTool", () => {
  let store: TodoStore

  beforeEach(() => {
    store = new TodoStore()
  })

  describe("list action", () => {
    it("returns empty list initially", () => {
      const result = executeTodoTool(store, { action: "list" })
      expect(result.success).toBe(true)
      expect(result.todos).toEqual([])
      expect(result.counts).toEqual({
        pending: 0,
        in_progress: 0,
        completed: 0,
        cancelled: 0,
      })
    })

    it("returns current todos with counts", () => {
      store.add("1", "Task A")
      store.add("2", "Task B")
      store.updateStatus("1", "in_progress")

      const result = executeTodoTool(store, { action: "list" })
      expect(result.success).toBe(true)
      expect(result.todos).toHaveLength(2)
      expect(result.counts?.in_progress).toBe(1)
      expect(result.counts?.pending).toBe(1)
    })
  })

  describe("add action", () => {
    it("adds a new todo", () => {
      const result = executeTodoTool(store, {
        action: "add",
        id: "task-1",
        content: "Implement feature X",
      })
      expect(result.success).toBe(true)
      expect(result.message).toContain("Added")
      expect(result.todos).toHaveLength(1)
      expect(result.todos?.[0].content).toBe("Implement feature X")
    })

    it("fails without id", () => {
      const result = executeTodoTool(store, {
        action: "add",
        content: "Missing ID",
      })
      expect(result.success).toBe(false)
      expect(result.error).toContain("requires 'id' and 'content'")
    })

    it("fails without content", () => {
      const result = executeTodoTool(store, {
        action: "add",
        id: "1",
      })
      expect(result.success).toBe(false)
      expect(result.error).toContain("requires 'id' and 'content'")
    })
  })

  describe("update action", () => {
    it("updates status", () => {
      store.add("1", "Task")
      const result = executeTodoTool(store, {
        action: "update",
        id: "1",
        status: "completed",
      })
      expect(result.success).toBe(true)
      expect(result.message).toContain("completed")
      expect(result.todos?.[0].status).toBe("completed")
    })

    it("fails without id", () => {
      const result = executeTodoTool(store, {
        action: "update",
        status: "completed",
      })
      expect(result.success).toBe(false)
      expect(result.error).toContain("requires 'id' and 'status'")
    })

    it("fails without status", () => {
      store.add("1", "Task")
      const result = executeTodoTool(store, {
        action: "update",
        id: "1",
      })
      expect(result.success).toBe(false)
      expect(result.error).toContain("requires 'id' and 'status'")
    })

    it("fails for non-existent id", () => {
      const result = executeTodoTool(store, {
        action: "update",
        id: "999",
        status: "completed",
      })
      expect(result.success).toBe(false)
      expect(result.error).toContain("not found")
    })
  })

  describe("write action", () => {
    it("replaces entire list", () => {
      store.add("old", "Old task")
      const result = executeTodoTool(store, {
        action: "write",
        items: [
          { id: "new-1", content: "New task 1" },
          { id: "new-2", content: "New task 2", status: "in_progress" },
        ],
      })
      expect(result.success).toBe(true)
      expect(result.message).toContain("Replaced")
      expect(result.todos).toHaveLength(2)
      expect(result.todos?.find((t) => t.id === "old")).toBeUndefined()
    })

    it("merges with existing when merge=true", () => {
      store.add("1", "Existing task")
      const result = executeTodoTool(store, {
        action: "write",
        items: [
          { id: "1", content: "Updated task", status: "completed" },
          { id: "2", content: "New task" },
        ],
        merge: true,
      })
      expect(result.success).toBe(true)
      expect(result.message).toContain("Merged")
      expect(result.todos).toHaveLength(2)
      expect(result.todos?.find((t) => t.id === "1")?.status).toBe("completed")
    })

    it("fails without items array", () => {
      const result = executeTodoTool(store, {
        action: "write",
      })
      expect(result.success).toBe(false)
      expect(result.error).toContain("requires 'items' array")
    })

    it("defaults status to pending", () => {
      const result = executeTodoTool(store, {
        action: "write",
        items: [{ id: "1", content: "Task without status" }],
      })
      expect(result.success).toBe(true)
      expect(result.todos?.[0].status).toBe("pending")
    })
  })

  describe("remove action", () => {
    it("removes existing item", () => {
      store.add("1", "Task to remove")
      store.add("2", "Task to keep")
      const result = executeTodoTool(store, {
        action: "remove",
        id: "1",
      })
      expect(result.success).toBe(true)
      expect(result.message).toContain("Removed")
      expect(result.todos).toHaveLength(1)
      expect(result.todos?.[0].id).toBe("2")
    })

    it("fails without id", () => {
      const result = executeTodoTool(store, {
        action: "remove",
      })
      expect(result.success).toBe(false)
      expect(result.error).toContain("requires 'id'")
    })
  })

  describe("unknown action", () => {
    it("returns error for unknown action", () => {
      const result = executeTodoTool(store, {
        action: "unknown" as any,
      })
      expect(result.success).toBe(false)
      expect(result.error).toContain("Unknown action")
    })
  })
})
