import { query } from "@anthropic-ai/claude-agent-sdk"
import type { SDKMessage, Options, AgentDefinition } from "@anthropic-ai/claude-agent-sdk"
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

export interface AgentQueryParams {
  prompt: string
  agentName: string
  systemPrompt: string
  model?: string
  cwd?: string
  maxTurns?: number
  tools?: string[]
  permissionMode?: "default" | "acceptEdits" | "bypassPermissions"
}

export interface AgentQueryResult {
  text: string
  sessionId?: string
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

// ---------------------------------------------------------------------------
// runAgentQuery — call Claude Agent SDK query()
// ---------------------------------------------------------------------------

export async function runAgentQuery(params: AgentQueryParams): Promise<AgentQueryResult> {
  // Validate input parameters
  const validated = AgentQueryParamsSchema.parse(params)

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
  }

  if (model) options.model = model

  console.log(`[sdk-agent] Starting query for ${agentName}, model=${model ?? "default"}`)

  const textParts: string[] = []
  let lastAssistantText = ""
  let sessionId: string | undefined

  try {
    const stream = query({ prompt, options })

    for await (const msg of stream) {
      // Capture session ID
      if ("session_id" in msg && typeof msg.session_id === "string") {
        sessionId = msg.session_id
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

  return { text: result, sessionId }
}
