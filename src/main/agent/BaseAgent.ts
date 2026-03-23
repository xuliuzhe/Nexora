import type { AgentConfig, AgentContext, AgentTask, AgentTaskResult, ToolProgressEvent } from './types'
import type { AgentBus } from './AgentBus'
import type { LLMMessage, ToolDefinition } from '../llm/types'
import type { ToolResult } from '../tool/types'

export class BaseAgent {
  readonly config: AgentConfig
  protected bus: AgentBus

  constructor(config: AgentConfig, bus: AgentBus) {
    this.config = config
    this.bus = bus
  }

  async execute(task: AgentTask, context: AgentContext): Promise<AgentTaskResult> {
    const startTime = Date.now()
    this.bus.emit({
      type: 'task.started', agentName: this.config.name,
      taskId: task.id, data: { description: task.description }, timestamp: startTime
    })

    try {
      if (context.abortSignal?.aborted) {
        return this.cancelledResult(task, startTime)
      }

      const result = await this.run(task, context)
      this.bus.emit({
        type: 'task.completed', agentName: this.config.name,
        taskId: task.id, data: result, timestamp: Date.now()
      })
      return { ...result, durationMs: Date.now() - startTime }
    } catch (err: any) {
      if (err.name === 'AbortError') {
        return this.cancelledResult(task, startTime)
      }

      const failResult: AgentTaskResult = {
        taskId: task.id, agentName: this.config.name,
        status: 'failed', output: String(err), summary: `任务失败: ${err}`,
        durationMs: Date.now() - startTime
      }
      this.bus.emit({
        type: 'task.failed', agentName: this.config.name,
        taskId: task.id, data: failResult, timestamp: Date.now()
      })
      return failResult
    } finally {
      this.bus.cleanupTask(task.id)
    }
  }

  protected async run(task: AgentTask, context: AgentContext): Promise<AgentTaskResult> {
    const messages = this.buildMessages(task, context)
    const toolDefs = this.resolveTools(context)
    const maxRounds = this.config.maxToolRounds ?? 20
    let totalUsage = { promptTokens: 0, completionTokens: 0 }

    for (let round = 0; round < maxRounds; round++) {
      const response = await context.llmClient.chat({
        messages,
        tools: toolDefs.length > 0 ? toolDefs : undefined,
        temperature: 0.3,
        abortSignal: context.abortSignal
      })
      totalUsage.promptTokens += response.usage.promptTokens
      totalUsage.completionTokens += response.usage.completionTokens

      if (response.finishReason !== 'tool_calls' || !response.toolCalls?.length) {
        return {
          taskId: task.id,
          agentName: this.config.name,
          status: 'completed',
          output: response.content,
          summary: `${this.config.name} 完成: ${task.description.slice(0, 50)}...`,
          usage: totalUsage,
          durationMs: 0
        }
      }

      messages.push({
        role: 'assistant',
        content: response.content,
        toolCalls: response.toolCalls
      })

      for (const toolCall of response.toolCalls) {
        const args = JSON.parse(toolCall.function.arguments)
        context.onProgress?.({
          taskId: task.id, agentName: this.config.name,
          round, totalRounds: maxRounds,
          toolName: toolCall.function.name, toolArgs: args,
          status: 'calling'
        })

        const result = await this.executeTool(toolCall.function.name, args, context)

        context.onProgress?.({
          taskId: task.id, agentName: this.config.name,
          round, totalRounds: maxRounds,
          toolName: toolCall.function.name, toolArgs: args,
          status: result.success ? 'executed' : 'error',
          result: result.output,
          error: result.success ? undefined : result.output
        })

        messages.push({
          role: 'tool',
          toolCallId: toolCall.id,
          content: result.output
        })
      }
    }

    return {
      taskId: task.id,
      agentName: this.config.name,
      status: 'completed',
      output: '已达到最大工具调用轮次。',
      summary: `${this.config.name} 达到最大轮次`,
      usage: totalUsage,
      durationMs: 0
    }
  }

  protected resolveTools(context: AgentContext): ToolDefinition[] {
    if (!this.config.tools?.length) return []
    if (context.toolRegistry) {
      return context.toolRegistry.getDefinitions(this.config.tools)
    }
    return []
  }

  private async executeTool(
    toolName: string, args: Record<string, unknown>, context: AgentContext
  ): Promise<ToolResult> {
    if (context.toolRegistry) {
      const executor = context.toolRegistry.get(toolName)
      if (!executor) return { success: false, output: `未知工具: ${toolName}` }
      return executor.execute(args, {
        workingDir: context.workingDir ?? process.cwd(),
        abortSignal: context.abortSignal,
        timeout: 30_000
      })
    }
    if (context.toolExecutor) {
      return context.toolExecutor(toolName, args)
    }
    return { success: false, output: '无可用工具执行器' }
  }

  protected buildMessages(task: AgentTask, context: AgentContext): LLMMessage[] {
    const messages: LLMMessage[] = [
      { role: 'system', content: this.config.systemPrompt }
    ]
    if (context.memories.length > 0) {
      messages.push({
        role: 'system',
        content: `相关历史记忆:\n${context.memories.join('\n---\n')}`
      })
    }
    messages.push({ role: 'user', content: task.description })
    return messages
  }

  private cancelledResult(task: AgentTask, startTime: number): AgentTaskResult {
    const result: AgentTaskResult = {
      taskId: task.id, agentName: this.config.name,
      status: 'cancelled', output: '任务已取消', summary: '用户取消了任务',
      durationMs: Date.now() - startTime
    }
    this.bus.emit({
      type: 'task.cancelled', agentName: this.config.name,
      taskId: task.id, data: result, timestamp: Date.now()
    })
    return result
  }
}
