import type Anthropic from "@anthropic-ai/sdk"
import { PlanStore, type CreatePlanInput, type Plan } from "./planStore.js"

// ---------------------------------------------------------------------------
// Tool Definitions
// ---------------------------------------------------------------------------

export const PLAN_TOOLS: Anthropic.Messages.Tool[] = [
  {
    name: "plan",
    description: `Manage implementation plans during planning mode. Use to:
- Save a new plan after analysis
- List existing plans
- View a specific plan

Actions:
- "save": Save a new plan (requires title + content)
- "list": List all saved plans
- "view": View a plan by ID or slug`,
    input_schema: {
      type: "object" as const,
      properties: {
        action: {
          type: "string",
          enum: ["save", "list", "view"],
          description: "The operation to perform",
        },
        title: {
          type: "string",
          description: "Plan title (for save)",
        },
        content: {
          type: "string",
          description: "Plan content in Markdown (for save)",
        },
        slug: {
          type: "string",
          description: "Optional URL-friendly slug (for save)",
        },
        id: {
          type: "string",
          description: "Plan ID or slug (for view)",
        },
      },
      required: ["action"],
    },
  },
]

// ---------------------------------------------------------------------------
// Tool Execution
// ---------------------------------------------------------------------------

export interface PlanToolInput {
  action: "save" | "list" | "view"
  title?: string
  content?: string
  slug?: string
  id?: string
}

export interface PlanToolResult {
  success: boolean
  message?: string
  error?: string
  plan?: Plan
  plans?: Array<{ id: string; title: string; createdAt: string }>
}

/**
 * Execute a plan tool action.
 */
export async function executePlanTool(
  store: PlanStore,
  input: PlanToolInput,
): Promise<PlanToolResult> {
  try {
    switch (input.action) {
      case "save": {
        if (!input.title || !input.content) {
          return { success: false, error: "save requires 'title' and 'content'" }
        }
        const plan = await store.save({
          title: input.title,
          content: input.content,
          slug: input.slug,
        })
        return {
          success: true,
          message: `Plan saved: ${plan.filePath}`,
          plan,
        }
      }

      case "list": {
        const plans = await store.list()
        return {
          success: true,
          plans: plans.map((p) => ({
            id: p.id,
            title: p.title,
            createdAt: p.createdAt,
          })),
        }
      }

      case "view": {
        if (!input.id) {
          return { success: false, error: "view requires 'id'" }
        }
        const plan = await store.get(input.id)
        if (!plan) {
          return { success: false, error: `Plan '${input.id}' not found` }
        }
        return {
          success: true,
          plan,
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
