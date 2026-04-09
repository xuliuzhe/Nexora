// ---------------------------------------------------------------------------
// TodoStore: Session-level task management for agents
// ---------------------------------------------------------------------------

/**
 * Todo item structure (matching Hermes convention)
 */
export interface TodoItem {
  id: string
  content: string
  status: "pending" | "in_progress" | "completed" | "cancelled"
}

/**
 * TodoStore - Session-level task list for agent self-management.
 *
 * Key differences from TaskStore:
 * - TodoStore: Agent's personal scratchpad within a session
 * - TaskStore: System-level task tracking across channels
 *
 * Features:
 * - Only one item can be in_progress at a time
 * - List order represents priority
 * - Merge mode for partial updates
 * - State injection for context compression recovery
 */
export class TodoStore {
  private items: TodoItem[] = []

  /**
   * Write/replace the todo list.
   *
   * @param todos - New todo items
   * @param merge - If true, merge by ID; if false, replace entire list
   * @returns Current todo list after operation
   */
  write(todos: TodoItem[], merge = false): TodoItem[] {
    if (!merge) {
      this.items = this.validateAndNormalize(todos)
      return this.read()
    }

    // Merge mode: update existing items by ID, append new ones
    const idMap = new Map(this.items.map((item) => [item.id, item]))

    for (const todo of todos) {
      if (idMap.has(todo.id)) {
        // Update existing
        idMap.set(todo.id, this.normalizeItem(todo))
      } else {
        // Append new
        idMap.set(todo.id, this.normalizeItem(todo))
      }
    }

    this.items = Array.from(idMap.values())
    return this.read()
  }

  /**
   * Read current todo list (returns a copy).
   */
  read(): TodoItem[] {
    return [...this.items]
  }

  /**
   * Add a single todo item.
   */
  add(id: string, content: string): TodoItem[] {
    const existing = this.items.find((item) => item.id === id)
    if (existing) {
      return this.read() // Silently ignore duplicate
    }

    this.items.push({
      id,
      content,
      status: "pending",
    })
    return this.read()
  }

  /**
   * Update a todo item's status.
   */
  updateStatus(id: string, status: TodoItem["status"]): TodoItem[] {
    const item = this.items.find((i) => i.id === id)
    if (!item) {
      throw new Error(`Todo item '${id}' not found`)
    }

    // Enforce single in_progress rule
    if (status === "in_progress") {
      for (const other of this.items) {
        if (other.id !== id && other.status === "in_progress") {
          other.status = "pending" // Demote other in_progress
        }
      }
    }

    item.status = status
    return this.read()
  }

  /**
   * Remove a todo item.
   */
  remove(id: string): TodoItem[] {
    const idx = this.items.findIndex((i) => i.id === id)
    if (idx !== -1) {
      this.items.splice(idx, 1)
    }
    return this.read()
  }

  /**
   * Get counts by status.
   */
  getCounts(): Record<TodoItem["status"], number> {
    const counts = { pending: 0, in_progress: 0, completed: 0, cancelled: 0 }
    for (const item of this.items) {
      counts[item.status]++
    }
    return counts
  }

  /**
   * Format for injection into system prompt after context compression.
   * Only includes active items (pending + in_progress).
   */
  formatForInjection(): string | null {
    const active = this.items.filter(
      (item) => item.status === "pending" || item.status === "in_progress",
    )

    if (active.length === 0) return null

    const lines = ["[当前待办事项]", ""]
    for (const item of active) {
      const marker = item.status === "in_progress" ? "▶" : "○"
      lines.push(`${marker} [${item.id}] ${item.content}`)
    }

    return lines.join("\n")
  }

  /**
   * Clear all items.
   */
  clear(): void {
    this.items = []
  }

  // ---------------------------------------------------------------------------
  // Private helpers
  // ---------------------------------------------------------------------------

  private validateAndNormalize(todos: TodoItem[]): TodoItem[] {
    const seen = new Set<string>()
    const result: TodoItem[] = []
    let hasInProgress = false

    for (const todo of todos) {
      if (seen.has(todo.id)) continue // Skip duplicates
      seen.add(todo.id)

      const normalized = this.normalizeItem(todo)

      // Enforce single in_progress
      if (normalized.status === "in_progress") {
        if (hasInProgress) {
          normalized.status = "pending"
        } else {
          hasInProgress = true
        }
      }

      result.push(normalized)
    }

    return result
  }

  private normalizeItem(item: TodoItem): TodoItem {
    return {
      id: String(item.id),
      content: String(item.content),
      status: this.normalizeStatus(item.status),
    }
  }

  private normalizeStatus(status: unknown): TodoItem["status"] {
    if (
      status === "pending" ||
      status === "in_progress" ||
      status === "completed" ||
      status === "cancelled"
    ) {
      return status
    }
    return "pending"
  }
}
