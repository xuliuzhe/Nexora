import { runAgentQuery, type AgentQueryParams } from "../services/sdkAgent.js"
import { loadAgent, loadAllAgents } from "../agent/loader.js"
import { resolveModel, type ModelConfig } from "../services/agentRunner.js"

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

/** Maximum delegation depth (prevents infinite recursion) */
export const MAX_DELEGATE_DEPTH = 2

/** Maximum concurrent child agents */
export const MAX_CONCURRENT_CHILDREN = 3

/** Tools that child agents cannot use */
const BLOCKED_TOOLS = new Set([
  "delegate_task", // Prevent nested delegation
])

/** Default tools for child agents */
const DEFAULT_CHILD_TOOLS = ["Read", "Edit", "Write", "Bash", "Glob", "Grep"]

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface DelegateTaskInput {
  /** Single task goal */
  goal?: string
  /** Context/background for the task */
  context?: string
  /** Tools to enable for this task */
  toolsets?: string[]
  /** Batch of tasks to run in parallel */
  tasks?: Array<{
    goal: string
    context?: string
    toolsets?: string[]
  }>
  /** Target agent to delegate to (optional, defaults to general worker) */
  agent?: string
  /** Maximum turns for the child agent */
  maxTurns?: number
}

export interface DelegateTaskResult {
  /** Results from each task */
  results: Array<{
    taskIndex: number
    goal: string
    status: "completed" | "failed" | "error"
    summary: string
    durationMs: number
    error?: string
  }>
  /** Total duration in milliseconds */
  totalDurationMs: number
}

export interface DelegateContext {
  /** Current delegation depth */
  depth: number
  /** Parent agent name */
  parentAgent: string
  /** Working directory */
  cwd: string
  /** Agents directory */
  agentsDir: string
  /** Model configuration */
  modelConfig: ModelConfig
}

// ---------------------------------------------------------------------------
// Child Agent Builder
// ---------------------------------------------------------------------------

function buildChildSystemPrompt(goal: string, context?: string): string {
  const sections = [
    "## Role",
    "你是一个专注的执行代理，负责完成单一任务。",
    "",
    "## Task",
    `**目标**: ${goal}`,
  ]

  if (context) {
    sections.push("", `**背景信息**: ${context}`)
  }

  sections.push(
    "",
    "## Guidelines",
    "- 专注于当前任务，不要偏离目标",
    "- 完成后简要总结你做了什么",
    "- 如果遇到无法解决的问题，说明原因",
    "- 不要询问用户，直接尝试解决问题",
  )

  return sections.join("\n")
}

function filterTools(requested: string[] | undefined): string[] {
  const tools = requested ?? DEFAULT_CHILD_TOOLS
  return tools.filter((t) => !BLOCKED_TOOLS.has(t))
}

// ---------------------------------------------------------------------------
// Single Task Executor
// ---------------------------------------------------------------------------

async function executeSingleTask(
  taskIndex: number,
  goal: string,
  context: string | undefined,
  toolsets: string[] | undefined,
  delegateCtx: DelegateContext,
): Promise<DelegateTaskResult["results"][0]> {
  const startTime = Date.now()

  try {
    // Load agent (use specified agent or default to programmer)
    const agentName = "programmer" // Default worker agent
    let agent
    try {
      agent = await loadAgent(delegateCtx.agentsDir, agentName)
    } catch {
      // If agent not found, create a minimal config
      agent = {
        dirName: "worker",
        config: {
          name: "Worker",
          description: "Task execution agent",
          model: "cheap" as const,
          skills: [],
        },
        instructions: "",
        memory: "",
        memoryDir: "",
      }
    }

    const modelId = resolveModel(agent.config.model, delegateCtx.modelConfig)
    const systemPrompt = buildChildSystemPrompt(goal, context)
    const tools = filterTools(toolsets)

    const params: AgentQueryParams = {
      prompt: `请执行以下任务：${goal}`,
      agentName: `child-${taskIndex}`,
      systemPrompt,
      model: modelId,
      cwd: delegateCtx.cwd,
      maxTurns: 30,
      tools,
      permissionMode: "bypassPermissions",
    }

    console.log(
      `[delegate] Starting child task ${taskIndex}: ${goal.slice(0, 50)}...`,
    )

    const result = await runAgentQuery(params)
    const durationMs = Date.now() - startTime

    console.log(
      `[delegate] Child task ${taskIndex} completed in ${durationMs}ms`,
    )

    return {
      taskIndex,
      goal,
      status: result.text ? "completed" : "failed",
      summary: result.text || "(no output)",
      durationMs,
    }
  } catch (err) {
    const durationMs = Date.now() - startTime
    const errorMsg = err instanceof Error ? err.message : String(err)

    console.error(`[delegate] Child task ${taskIndex} error:`, errorMsg)

    return {
      taskIndex,
      goal,
      status: "error",
      summary: "",
      durationMs,
      error: errorMsg,
    }
  }
}

// ---------------------------------------------------------------------------
// Delegate Task Executor
// ---------------------------------------------------------------------------

export async function executeDelegateTask(
  input: DelegateTaskInput,
  ctx: DelegateContext,
): Promise<DelegateTaskResult> {
  const startTime = Date.now()

  // Check depth limit
  if (ctx.depth >= MAX_DELEGATE_DEPTH) {
    return {
      results: [
        {
          taskIndex: 0,
          goal: input.goal ?? "unknown",
          status: "error",
          summary: "",
          durationMs: 0,
          error: `Delegation depth limit reached (max ${MAX_DELEGATE_DEPTH})`,
        },
      ],
      totalDurationMs: Date.now() - startTime,
    }
  }

  // Build task list
  const tasks: Array<{ goal: string; context?: string; toolsets?: string[] }> =
    input.tasks ?? (input.goal ? [{ goal: input.goal, context: input.context, toolsets: input.toolsets }] : [])

  if (tasks.length === 0) {
    return {
      results: [
        {
          taskIndex: 0,
          goal: "unknown",
          status: "error",
          summary: "",
          durationMs: 0,
          error: "No tasks provided (need 'goal' or 'tasks' array)",
        },
      ],
      totalDurationMs: Date.now() - startTime,
    }
  }

  console.log(
    `[delegate] Delegating ${tasks.length} task(s) at depth ${ctx.depth}`,
  )

  // Execute tasks (with concurrency limit)
  const results: DelegateTaskResult["results"] = []
  const childCtx: DelegateContext = { ...ctx, depth: ctx.depth + 1 }

  // Process in batches to respect concurrency limit
  for (let i = 0; i < tasks.length; i += MAX_CONCURRENT_CHILDREN) {
    const batch = tasks.slice(i, i + MAX_CONCURRENT_CHILDREN)
    const batchPromises = batch.map((task, batchIdx) =>
      executeSingleTask(
        i + batchIdx,
        task.goal,
        task.context,
        task.toolsets,
        childCtx,
      ),
    )

    const batchResults = await Promise.all(batchPromises)
    results.push(...batchResults)
  }

  return {
    results,
    totalDurationMs: Date.now() - startTime,
  }
}

// ---------------------------------------------------------------------------
// Validation
// ---------------------------------------------------------------------------

export function validateDelegateInput(input: unknown): DelegateTaskInput {
  if (typeof input !== "object" || input === null) {
    throw new Error("Input must be an object")
  }

  const obj = input as Record<string, unknown>

  // Must have either goal or tasks
  if (!obj.goal && !obj.tasks) {
    throw new Error("Must provide either 'goal' or 'tasks' array")
  }

  // Validate tasks array if present
  if (obj.tasks) {
    if (!Array.isArray(obj.tasks)) {
      throw new Error("'tasks' must be an array")
    }
    for (const task of obj.tasks) {
      if (typeof task !== "object" || !task || typeof (task as any).goal !== "string") {
        throw new Error("Each task must have a 'goal' string")
      }
    }
  }

  return obj as DelegateTaskInput
}
