import type Anthropic from "@anthropic-ai/sdk"
import { TodoStore, type TodoItem } from "./todoStore.js"

// ---------------------------------------------------------------------------
// Tool Definitions
// ---------------------------------------------------------------------------

export const TODO_TOOLS: Anthropic.Messages.Tool[] = [
  {
    name: "todo",
    description: `Manage your personal task list for the current session. Use for:
- Complex tasks requiring 3+ steps
- Multiple user requests to track
- Breaking down work into manageable pieces

Actions:
- "list": View current todos
- "add": Add a new todo (provide id + content)
- "update": Change todo status (provide id + status)
- "write": Replace or merge entire list (provide items array, optional merge=true)
- "remove": Delete a todo (provide id)

Status values: pending, in_progress, completed, cancelled
Note: Only one item can be in_progress at a time.`,
    input_schema: {
      type: "object" as const,
      properties: {
        action: {
          type: "string",
          enum: ["list", "add", "update", "write", "remove"],
          description: "The operation to perform",
        },
        id: {
          type: "string",
          description: "Todo item ID (for add/update/remove)",
        },
        content: {
          type: "string",
          description: "Todo content (for add)",
        },
        status: {
          type: "string",
          enum: ["pending", "in_progress", "completed", "cancelled"],
          description: "New status (for update)",
        },
        items: {
          type: "array",
          items: {
            type: "object",
            properties: {
              id: { type: "string" },
              content: { type: "string" },
              status: {
                type: "string",
                enum: ["pending", "in_progress", "completed", "cancelled"],
              },
            },
            required: ["id", "content"],
          },
          description: "Todo items array (for write)",
        },
        merge: {
          type: "boolean",
          description: "If true, merge with existing items instead of replacing (for write)",
        },
      },
      required: ["action"],
    },
  },
]

// ---------------------------------------------------------------------------
// Tool Execution
// ---------------------------------------------------------------------------

export interface TodoToolInput {
  action: "list" | "add" | "update" | "write" | "remove"
  id?: string
  content?: string
  status?: TodoItem["status"]
  items?: Array<{ id: string; content: string; status?: TodoItem["status"] }>
  merge?: boolean
}

export interface TodoToolResult {
  success: boolean
  message?: string
  error?: string
  todos?: TodoItem[]
  counts?: Record<TodoItem["status"], number>
}

/**
 * Execute a todo tool action.
 */
export function executeTodoTool(
  store: TodoStore,
  input: TodoToolInput,
): TodoToolResult {
  try {
    switch (input.action) {
      case "list": {
        const todos = store.read()
        return {
          success: true,
          todos,
          counts: store.getCounts(),
        }
      }

      case "add": {
        if (!input.id || !input.content) {
          return { success: false, error: "add requires 'id' and 'content'" }
        }
        const todos = store.add(input.id, input.content)
        return {
          success: true,
          message: `Added todo '${input.id}'`,
          todos,
          counts: store.getCounts(),
        }
      }

      case "update": {
        if (!input.id || !input.status) {
          return { success: false, error: "update requires 'id' and 'status'" }
        }
        const todos = store.updateStatus(input.id, input.status)
        return {
          success: true,
          message: `Updated '${input.id}' to '${input.status}'`,
          todos,
          counts: store.getCounts(),
        }
      }

      case "write": {
        if (!input.items || !Array.isArray(input.items)) {
          return { success: false, error: "write requires 'items' array" }
        }
        const normalized = input.items.map((item) => ({
          id: item.id,
          content: item.content,
          status: item.status ?? ("pending" as const),
        }))
        const todos = store.write(normalized, input.merge ?? false)
        return {
          success: true,
          message: input.merge ? "Merged todo list" : "Replaced todo list",
          todos,
          counts: store.getCounts(),
        }
      }

      case "remove": {
        if (!input.id) {
          return { success: false, error: "remove requires 'id'" }
        }
        const todos = store.remove(input.id)
        return {
          success: true,
          message: `Removed todo '${input.id}'`,
          todos,
          counts: store.getCounts(),
        }
      }

      default:
        return { success: false, error: `Unknown action: ${input.action}` }
    }
  } catch (err) {
    return {
      success: false,
      error: err instanceof Error ? err.message : String(err),
    }
  }
}
