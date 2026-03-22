import type { ToolDefinition } from '../llm/types'

export interface ToolExecutor {
  definition: ToolDefinition
  execute(args: Record<string, unknown>, context: ToolContext): Promise<ToolResult>
}

export interface ToolContext {
  workingDir: string
  abortSignal?: AbortSignal
  timeout?: number
  onProgress?: (msg: string) => void
}

export interface ToolResult {
  success: boolean
  output: string
  truncated?: boolean
}
