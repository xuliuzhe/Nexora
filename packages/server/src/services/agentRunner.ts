import type { LoadedAgent } from "../agent/loader"

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface PromptContext {
  taskTitle?: string
  taskDescription?: string
  acceptanceCriteria?: string[]
  handoffSummary?: string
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

  // 2. Instructions (AGENT.md content)
  const instructions = agent.instructions.trim()
  if (instructions.length > 0) {
    sections.push(`## Instructions\n${instructions}`)
  }

  // 3. Memory
  const memory = agent.memory.trim()
  if (memory.length > 0) {
    sections.push(`## Memory\n${memory}`)
  }

  // 4. Current Task
  if (ctx.taskTitle) {
    let taskSection = `## Current Task\n**${ctx.taskTitle}**`
    if (ctx.taskDescription) {
      taskSection += `\n${ctx.taskDescription}`
    }
    if (ctx.acceptanceCriteria && ctx.acceptanceCriteria.length > 0) {
      const criteriaList = ctx.acceptanceCriteria.map((c) => `- ${c}`).join("\n")
      taskSection += `\n\n**Acceptance Criteria:**\n${criteriaList}`
    }
    sections.push(taskSection)
  }

  // 5. Handoff Context
  if (ctx.handoffSummary) {
    sections.push(`## Handoff Context\n${ctx.handoffSummary}`)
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
