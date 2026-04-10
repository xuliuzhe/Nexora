import { query } from "@anthropic-ai/claude-agent-sdk"
import type { SDKMessage, Options, AgentDefinition } from "@anthropic-ai/claude-agent-sdk"
import type { BetaRawMessageStreamEvent } from "@anthropic-ai/sdk/resources/beta/messages/messages.mjs"
import { z } from "zod"

// ---------------------------------------------------------------------------
// Types & Validation
// ---------------------------------------------------------------------------

export const AgentQueryParamsSchema = z.object({
  prompt: z.string().min(1, "prompt cannot be empty"),
  agentName: z.string().min(1, "agentName cannot be empty"),
  systemPrompt: z.string(),
  model: z.string().optional(),
  cwd: z.string().optional(),
  maxTurns: z.number().int().min(1).max(100).optional(),
  tools: z.array(z.string()).optional(),
  permissionMode: z.enum(["default", "acceptEdits", "bypassPermissions"]).optional(),
})

export interface StreamCallbacks {
  onDelta?: (delta: string) => void
}

export interface AgentQueryParams {
  prompt: string
  agentName: string
  systemPrompt: string
  model?: string
  cwd?: string
  maxTurns?: number
  tools?: string[]
  permissionMode?: "default" | "acceptEdits" | "bypassPermissions"
  stream?: StreamCallbacks
}

export interface AgentUsage {
  inputTokens: number
  outputTokens: number
  totalCostUsd: number
  model: string
}

export interface AgentQueryResult {
  text: string
  sessionId?: string
  usage?: AgentUsage
}

// ---------------------------------------------------------------------------
// collectText — extract text from SDK message stream
// ---------------------------------------------------------------------------

function extractText(msg: SDKMessage): string {
  if (msg.type === "assistant" && msg.message) {
    if (typeof msg.message === "string") return msg.message
    if (typeof msg.message.content === "string") return msg.message.content
    if (Array.isArray(msg.message.content)) {
      return msg.message.content
        .filter((b) => b.type === "text" && "text" in b)
        .map((b) => ("text" in b ? (b as { text: string }).text : ""))
        .join("\n")
    }
  }
  return ""
}

/** Extract delta text from BetaRawMessageStreamEvent */
function extractDeltaText(event: BetaRawMessageStreamEvent): string {
  if (event.type === "content_block_delta" && event.delta.type === "text_delta") {
    return event.delta.text
  }
  return ""
}

// ---------------------------------------------------------------------------
// runAgentQuery — call Claude Agent SDK query()
// ---------------------------------------------------------------------------

export async function runAgentQuery(params: AgentQueryParams): Promise<AgentQueryResult> {
  // Validate input parameters (exclude stream from schema validation)
  const { stream: callbacks, ...rest } = params
  const validated = AgentQueryParamsSchema.parse(rest)

  const { prompt, agentName, systemPrompt, model, cwd, maxTurns, tools, permissionMode } = validated

  // Build agent definition
  const agentDef: AgentDefinition = {
    description: `Agent: ${agentName}`,
    prompt: systemPrompt,
    maxTurns: maxTurns ?? 30,
    permissionMode: permissionMode ?? "bypassPermissions",
  }

  if (model) agentDef.model = model
  if (tools) agentDef.tools = tools

  const options: Options = {
    agent: agentName,
    agents: { [agentName]: agentDef },
    cwd: cwd ?? process.cwd(),
    permissionMode: permissionMode ?? "bypassPermissions",
    allowDangerouslySkipPermissions: true,
    persistSession: false,
    pathToClaudeCodeExecutable: process.env.CLAUDE_CODE_PATH ?? "/opt/homebrew/bin/claude",
    includePartialMessages: !!callbacks,
  }

  if (model) options.model = model

  console.log(`[sdk-agent] Starting query for ${agentName}, model=${model ?? "default"}, streaming=${!!callbacks}`)

  let lastAssistantText = ""
  let sessionId: string | undefined
  let usage: AgentUsage | undefined

  try {
    const stream = query({ prompt, options })

    for await (const msg of stream) {
      // Capture session ID
      if ("session_id" in msg && typeof msg.session_id === "string") {
        sessionId = msg.session_id
      }

      // Handle streaming delta events
      if (msg.type === "stream_event" && callbacks?.onDelta) {
        const delta = extractDeltaText(msg.event as BetaRawMessageStreamEvent)
        if (delta) {
          callbacks.onDelta(delta)
        }
      }

      // Capture usage from result message
      if (msg.type === "result" && "usage" in msg && "total_cost_usd" in msg) {
        const resultMsg = msg as {
          usage: { input_tokens: number; output_tokens: number }
          total_cost_usd: number
          modelUsage?: Record<string, { inputTokens: number; outputTokens: number; costUSD: number }>
        }

        // Get the primary model from modelUsage
        const modelKeys = Object.keys(resultMsg.modelUsage ?? {})
        const primaryModel = modelKeys[0] ?? model ?? "unknown"

        usage = {
          inputTokens: resultMsg.usage.input_tokens,
          outputTokens: resultMsg.usage.output_tokens,
          totalCostUsd: resultMsg.total_cost_usd,
          model: primaryModel,
        }
        console.log(`[sdk-agent] Usage captured: ${usage.inputTokens} in, ${usage.outputTokens} out, $${usage.totalCostUsd.toFixed(6)}`)
      }

      const text = extractText(msg)
      if (text) {
        // Only keep the last assistant message as final reply
        // Earlier messages are intermediate tool-loop outputs
        lastAssistantText = text
      }
    }
  } catch (err) {
    console.error(`[sdk-agent] Query failed for ${agentName}:`, err)
    throw err
  }

  const result = lastAssistantText.trim()
  console.log(`[sdk-agent] ${agentName} completed (${result.length} chars)`)

  return { text: result, sessionId, usage }
}
