import type Anthropic from "@anthropic-ai/sdk"

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface ChannelMember {
  /** Agent directory name (used as ID) */
  name: string
  /** Display name shown to users */
  displayName: string
  /** Agent description/specialty */
  description: string
}

export interface DelegateInput {
  /** Target agent to delegate to */
  agent: string
  /** Task description */
  task: string
  /** Whether to wait for completion (default true) */
  waitForResult?: boolean
}

export interface DelegateResult {
  success: boolean
  /** Target agent name */
  agent: string
  /** Task that was delegated */
  task: string
  /** Result from the agent (if waitForResult=true) */
  result?: string
  /** Error message if failed */
  error?: string
}

// ---------------------------------------------------------------------------
// Tool Schema Builder
// ---------------------------------------------------------------------------

/**
 * Build delegate tool schema with dynamic enum of available agents.
 * This ensures the LLM can only delegate to actual channel members.
 */
export function buildDelegateToolSchema(
  availableAgents: ChannelMember[],
  selfName: string,
): Anthropic.Tool {
  // Filter out self from available agents
  const others = availableAgents.filter((a) => a.name !== selfName)
  const agentEnum = others.map((a) => a.displayName)
  const agentDescriptions = others
    .map((a) => `- ${a.displayName}: ${a.description}`)
    .join("\n")

  return {
    name: "delegate",
    description: `委托任务给频道内的其他成员，等待完成后返回结果。

可委托的成员：
${agentDescriptions}

使用场景：
- 需要其他专业领域的帮助时
- 代码写完需要审查时
- 任务需要分工协作时

注意：
- 委托后会等待对方完成，你会收到结果
- 根据结果决定是否需要继续委托或结束
- 你是任务负责人，确保任务完成才能回复用户`,
    input_schema: {
      type: "object" as const,
      properties: {
        agent: {
          type: "string",
          enum: agentEnum.length > 0 ? agentEnum : ["(无可用成员)"],
          description: "要委托的成员名称",
        },
        task: {
          type: "string",
          description: "任务描述，要具体清晰，包含必要的上下文信息",
        },
      },
      required: ["agent", "task"],
    },
  }
}

// ---------------------------------------------------------------------------
// Members Block Builder
// ---------------------------------------------------------------------------

/**
 * Build a prompt block describing available channel members.
 */
export function buildMembersBlock(
  members: ChannelMember[],
  selfName: string,
): string {
  const others = members.filter((m) => m.name !== selfName)
  if (others.length === 0) {
    return ""
  }

  const memberList = others
    .map((m) => `- **${m.displayName}** — ${m.description}`)
    .join("\n")

  return `## 频道成员

${memberList}

需要他人帮助时，使用 \`delegate\` 工具委托任务。委托后等待结果返回，验证结果，决定是否继续委托或完成任务。`
}

// ---------------------------------------------------------------------------
// Validation
// ---------------------------------------------------------------------------

export function validateDelegateInput(
  input: unknown,
  availableAgents: ChannelMember[],
): DelegateInput {
  if (typeof input !== "object" || input === null) {
    throw new Error("Input must be an object")
  }

  const obj = input as Record<string, unknown>

  if (typeof obj.agent !== "string" || !obj.agent.trim()) {
    throw new Error("'agent' must be a non-empty string")
  }

  if (typeof obj.task !== "string" || !obj.task.trim()) {
    throw new Error("'task' must be a non-empty string")
  }

  // Validate agent exists
  const targetAgent = availableAgents.find(
    (a) => a.displayName === obj.agent || a.name === obj.agent,
  )
  if (!targetAgent) {
    const available = availableAgents.map((a) => a.displayName).join(", ")
    throw new Error(
      `Agent "${obj.agent}" not found. Available: ${available || "(none)"}`,
    )
  }

  return {
    agent: targetAgent.name, // Use internal name
    task: obj.task as string,
    waitForResult: obj.waitForResult !== false,
  }
}

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

/** Maximum delegation depth to prevent infinite loops */
export const MAX_DELEGATE_DEPTH = 5

/** Delegation depth tracking key in context */
export const DELEGATE_DEPTH_KEY = "__delegateDepth__"
