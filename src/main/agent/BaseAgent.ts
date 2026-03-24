import type { AgentConfig, AgentContext, AgentTask, AgentTaskResult, ToolProgressEvent } from './types'
import type { AgentBus } from './AgentBus'
import type { LLMMessage, ToolDefinition } from '../llm/types'
import type { ToolResult } from '../tool/types'
import type { Skill } from '../skill/SkillTypes'
import type { TraceLogger } from '../log/TraceLogger'
import { AgentLogger } from './AgentLogger'

function truncate(text: string, maxChars: number): string {
  if (text.length <= maxChars) return text
  return text.slice(0, maxChars - 3) + '...'
}

export class BaseAgent {
  readonly config: AgentConfig
  protected bus: AgentBus
  private _skills: Skill[] = []
  private _memoryContext: { agentMemory: string; userMemory: string[] } | null = null
  private _traceLogger: TraceLogger | null = null
  private _currentTraceId: string | undefined
  private _currentSpanId: string | undefined

  constructor(config: AgentConfig, bus: AgentBus) {
    this.config = config
    this.bus = bus
  }

  setSkills(skills: Skill[]): void {
    this._skills = skills
  }

  setTraceLogger(logger: TraceLogger): void {
    this._traceLogger = logger
  }

  setCurrentTrace(traceId: string, parentSpanId?: string): void {
    this._currentTraceId = traceId
    this._currentSpanId = parentSpanId
  }

  setMemoryContext(ctx: { agentMemory: string; userMemory: string[] }): void {
    this._memoryContext = ctx
  }

  protected getEnhancedSystemPrompt(): string {
    let prompt = this.config.systemPrompt

    if (this._skills.length > 0) {
      const skillsContent = this.buildSkillsSection(this._skills)
      if (skillsContent) {
        prompt += '\n\n--- 以下是你的专业技能 ---\n\n' + skillsContent
      }
    }

    if (this._memoryContext) {
      if (this._memoryContext.agentMemory) {
        prompt += '\n\n--- 工作记忆 ---\n' + truncate(this._memoryContext.agentMemory, 2000)
      }
      if (this._memoryContext.userMemory.length > 0) {
        prompt += '\n\n--- 关于用户 ---\n' + truncate(this._memoryContext.userMemory.join('\n'), 2000)
      }
    }

    return prompt
  }

  private buildSkillsSection(skills: Skill[]): string {
    const MAX_CHARS = 6000  // ~1500 tokens rough estimate
    let result = ''
    for (const skill of skills) {
      const entry = `## ${skill.name}\n${skill.content}\n\n`
      if (result.length + entry.length > MAX_CHARS) break
      result += entry
    }
    return result.trim()
  }

  async execute(task: AgentTask, context: AgentContext): Promise<AgentTaskResult> {
    const startTime = Date.now()
    const rawLayer = (this as any).layer ?? 'worker'
    const role = rawLayer === 'director' ? 'router' : 'executor'
    AgentLogger.log(this.config.name, role, 'info', `开始执行任务: ${task.description.slice(0, 100)}`)

    let spanId: string | undefined
    if (this._traceLogger && this._currentTraceId) {
      spanId = this._traceLogger.startSpan(this._currentTraceId, {
        agentName: this.config.name,
        spanType: 'agent_run',
        name: `${this.config.name}: ${task.description.slice(0, 80)}`,
        input: task.description,
      })
    }

    this.bus.emit({
      type: 'task.started', agentName: this.config.name,
      taskId: task.id, data: { description: task.description }, timestamp: startTime
    })

    try {
      if (context.abortSignal?.aborted) {
        AgentLogger.log(this.config.name, role, 'warn', '任务已被取消（开始前）')
        if (spanId && this._traceLogger) {
          this._traceLogger.endSpan(spanId, { status: 'cancelled', output: '任务已取消（开始前）' })
        }
        return this.cancelledResult(task, startTime)
      }

      const result = await this.run(task, context)
      this.bus.emit({
        type: 'task.completed', agentName: this.config.name,
        taskId: task.id, data: result, timestamp: Date.now()
      })
      const durationMs = Date.now() - startTime
      AgentLogger.log(this.config.name, role, 'info', `任务完成: ${result.status}`, { durationMs })
      if (spanId && this._traceLogger) {
        this._traceLogger.endSpan(spanId, {
          status: 'completed',
          output: result.output,
          durationMs,
          promptTokens: result.usage?.promptTokens,
          completionTokens: result.usage?.completionTokens,
        })
      }
      return { ...result, durationMs }
    } catch (err: any) {
      if (err.name === 'AbortError') {
        AgentLogger.log(this.config.name, role, 'warn', '任务已被取消')
        if (spanId && this._traceLogger) {
          this._traceLogger.endSpan(spanId, { status: 'cancelled', output: '任务已取消', durationMs: Date.now() - startTime })
        }
        return this.cancelledResult(task, startTime)
      }

      AgentLogger.log(this.config.name, role, 'error', `任务异常: ${err.message ?? err}`)
      if (spanId && this._traceLogger) {
        this._traceLogger.endSpan(spanId, {
          status: 'failed',
          output: String(err),
          durationMs: Date.now() - startTime,
        })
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
      let llmSpanId: string | undefined
      if (this._traceLogger && this._currentTraceId) {
        llmSpanId = this._traceLogger.startSpan(this._currentTraceId, {
          agentName: this.config.name,
          spanType: 'llm_call',
          name: `LLM round ${round}`,
          input: JSON.stringify(messages.slice(-2).map(m => ({
            role: m.role,
            content: typeof m.content === 'string' ? m.content.slice(0, 200) : '...'
          }))),
          parentSpanId: this._currentSpanId,
        })
      }

      const response = await context.llmClient.chat({
        messages,
        tools: toolDefs.length > 0 ? toolDefs : undefined,
        temperature: 0.3,
        abortSignal: context.abortSignal
      })
      totalUsage.promptTokens += response.usage.promptTokens
      totalUsage.completionTokens += response.usage.completionTokens

      if (llmSpanId && this._traceLogger) {
        this._traceLogger.endSpan(llmSpanId, {
          status: 'completed',
          output: response.content?.slice(0, 500),
          promptTokens: response.usage.promptTokens,
          completionTokens: response.usage.completionTokens,
        })
      }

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

        let toolSpanId: string | undefined
        if (this._traceLogger && this._currentTraceId) {
          toolSpanId = this._traceLogger.startSpan(this._currentTraceId, {
            agentName: this.config.name,
            spanType: 'tool_call',
            name: `${toolCall.function.name}`,
            input: toolCall.function.arguments,
            parentSpanId: this._currentSpanId,
          })
        }

        const result = await this.executeTool(toolCall.function.name, args, context)

        if (toolSpanId && this._traceLogger) {
          this._traceLogger.endSpan(toolSpanId, {
            status: result.success ? 'completed' : 'failed',
            output: result.output?.slice(0, 2000),
          })
        }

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
      { role: 'system', content: this.getEnhancedSystemPrompt() }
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
