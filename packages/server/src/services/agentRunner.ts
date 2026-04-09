import type { LoadedAgent } from "../agent/loader"
import { buildSkillsPromptBlock } from "../skills/tools.js"

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface PromptContext {
  taskTitle?: string
  taskDescription?: string
  acceptanceCriteria?: string[]
  handoffSummary?: string
  skillsBlock?: string // Pre-built skills index block
  memoryBlock?: string // Pre-built memory block (frozen snapshot)
  userProfileBlock?: string // Pre-built user profile block (frozen snapshot)
  todoBlock?: string // Current todo list (from TodoStore.formatForInjection)
  membersBlock?: string // Channel members for delegation
  delegateDepth?: number // Current delegation depth
  projectDocBlock?: string // Project documentation (PROJECT.md or CLAUDE.md)
}

export interface ModelConfig {
  cheap: string
  standard: string
  expensive: string
}

export interface LLMTierSettings {
  apiKey: string
  baseUrl?: string
  model: string
}

export interface LLMSettings {
  cheap?: LLMTierSettings
  standard?: LLMTierSettings
  expensive?: LLMTierSettings
}

// ---------------------------------------------------------------------------
// buildSystemPrompt
// ---------------------------------------------------------------------------

/**
 * Builds a system prompt from agent config + AGENT.md + memory + task context.
 * Each section is only included when it has content.
 */
export function buildSystemPrompt(agent: LoadedAgent, ctx: PromptContext): string {
  const sections: string[] = []

  // 1. Role section (always present)
  sections.push(`## Role\n${agent.config.description}`)

  // 2. Output Format (always present)
  sections.push(`## Output Format
你是团队聊天中的一员，像同事在群里说话。
- 禁止开头寒暄和重复问题，直接说结论
- 讨论问题时简短几句话，执行任务时可以详细把事做完
- 用加粗代替大标题，代码标注 \`file:line\`
- 用户让你做完后通知某人，用 @对方名字`)

  // 2.5. Collaboration (always present)
  sections.push(`## Collaboration
你在多人频道，其他 Agent 会看到你的消息。
- 别人说过的不重复，只补充自己专业的部分
- 不涉及你的专长就简短回应或不说话
- 需要他人帮助时，使用 delegate 工具委托任务，不要用 @mention`)

  // 2.6. Channel Members (for delegation)
  if (ctx.membersBlock && ctx.membersBlock.trim().length > 0) {
    sections.push(ctx.membersBlock)
  }

  // 2.7. Delegation depth warning
  if (ctx.delegateDepth !== undefined && ctx.delegateDepth > 0) {
    const remaining = 5 - ctx.delegateDepth
    if (remaining <= 2) {
      sections.push(`## ⚠️ 委托深度提醒
当前委托深度: ${ctx.delegateDepth}/5
剩余可委托次数: ${remaining}
请尽快完成任务并返回结果，避免继续委托。`)
    }
  }

  // 3. Instructions (AGENT.md content)
  const instructions = agent.instructions.trim()
  if (instructions.length > 0) {
    sections.push(`## Instructions\n${instructions}`)
  }

  // 3.5. Project Documentation (PROJECT.md or CLAUDE.md from channel's projectDir)
  if (ctx.projectDocBlock && ctx.projectDocBlock.trim().length > 0) {
    sections.push(ctx.projectDocBlock)
  }

  // 4. Memory (new enhanced memory system)
  // Uses frozen snapshot from MemoryStore if available, falls back to agent.memory
  if (ctx.memoryBlock && ctx.memoryBlock.trim().length > 0) {
    sections.push(ctx.memoryBlock)
  } else {
    const memory = agent.memory.trim()
    if (memory.length > 0) {
      sections.push(
        `## Memory\nFile: ${agent.memoryDir}/MEMORY.md\n\n${memory}`,
      )
    } else {
      sections.push(
        `## Memory\nFile: ${agent.memoryDir}/MEMORY.md\n\n(empty — use memory tool to save learnings)`,
      )
    }
  }

  // 4.5. User Profile (from enhanced memory system)
  if (ctx.userProfileBlock && ctx.userProfileBlock.trim().length > 0) {
    sections.push(ctx.userProfileBlock)
  }

  // 5. Current Task
  if (ctx.taskTitle) {
    let taskSection = `## Current Task\n**${ctx.taskTitle}**`
    if (ctx.taskDescription) {
      taskSection += `\n${ctx.taskDescription}`
    }
    if (ctx.acceptanceCriteria && ctx.acceptanceCriteria.length > 0) {
      const criteriaList = ctx.acceptanceCriteria.map((c) => `- ${c}`).join("\n")
      taskSection += `\n\n**Acceptance Criteria:**\n${criteriaList}`
    }
    taskSection += `\n\n**工作方式：**
- 你正在执行任务，必须用工具完成实际操作（read_file → 分析 → write_file 修改）
- 禁止在聊天中贴大段代码，用工具直接改文件
- 改完后在聊天中简要说明改了什么、为什么这样改
- 如果文件很大，分多次 read_file 读取相关部分，再用 write_file 写回`
    sections.push(taskSection)
  }

  // 6. Handoff Context
  if (ctx.handoffSummary) {
    sections.push(`## Handoff Context\n${ctx.handoffSummary}`)
  }

  // 7. Skills (pre-built index block)
  if (ctx.skillsBlock && ctx.skillsBlock.trim().length > 0) {
    sections.push(ctx.skillsBlock)
  }

  // 8. Todo list (session-level task tracking)
  if (ctx.todoBlock && ctx.todoBlock.trim().length > 0) {
    sections.push(`## Session Tasks\n${ctx.todoBlock}`)
  }

  return sections.join("\n\n")
}

// ---------------------------------------------------------------------------
// resolveModel
// ---------------------------------------------------------------------------

/**
 * Maps model tier ("cheap" | "standard" | "expensive") to concrete model ID.
 */
export function resolveModel(
  tier: "cheap" | "standard" | "expensive",
  config: ModelConfig,
): string {
  return config[tier]
}
