import type { AgentConfig, AgentContext, AgentTask, AgentTaskResult, ToolProgressEvent } from './types'
import type { AgentBus } from './AgentBus'
import type { LLMMessage, ToolDefinition } from '../llm/types'
import type { ToolResult } from '../tool/types'
import type { Skill } from '../skill/SkillTypes'
import type { TraceLogger } from '../log/TraceLogger'
import type { Script } from '../script/types'
import { AgentLogger } from './AgentLogger'
import { ScriptMatcher } from '../script/ScriptMatcher'
import { ScriptExecutor } from '../script/ScriptExecutor'

function truncate(text: string, maxChars: number): string {
  if (text.length <= maxChars) return text
  return text.slice(0, maxChars - 3) + '...'
}

export class BaseAgent {
  readonly config: AgentConfig
  protected bus: AgentBus
  private _skills: Skill[] = []
  private _scripts: Script[] = []
  private _memoryContext: { agentMemory: string; userMemory: string[] } | null = null
  private _traceLogger: TraceLogger | null = null
  private _currentTraceId: string | undefined
  private _currentSpanId: string | undefined
  private _scriptMatcher: ScriptMatcher = new ScriptMatcher()
  private _scriptExecutor: ScriptExecutor = new ScriptExecutor()

  constructor(config: AgentConfig, bus: AgentBus) {
    this.config = config
    this.bus = bus
  }

  setSkills(skills: Skill[]): void {
    this._skills = skills
  }

  setScripts(scripts: Script[]): void {
    this._scripts = scripts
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
    // 1. 脚本优先：尝试匹配并执行脚本
    if (this._scripts.length > 0) {
      const scriptResult = await this.tryExecuteScript(task, context)
      if (scriptResult) {
        return scriptResult
      }
    }

    // 2. 没有匹配的脚本，走正常的 LLM + Tool 流程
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

  /**
   * 尝试匹配并执行脚本
   * @returns 如果成功匹配并执行脚本，返回结果；否则返回 null
   */
  private async tryExecuteScript(task: AgentTask, context: AgentContext): Promise<AgentTaskResult | null> {
    const startTime = Date.now()

    // 匹配脚本
    const match = this._scriptMatcher.getBestMatch(task.description, this._scripts)

    if (!match || match.score < 0.3) {
      // 没有匹配的脚本
      AgentLogger.log(this.config.name, 'executor', 'debug', '未找到匹配的脚本，使用 LLM 处理')
      return null
    }

    const { script } = match
    AgentLogger.log(this.config.name, 'executor', 'info', `匹配到脚本: ${script.metadata.display_name} (得分: ${(match.score * 100).toFixed(0)}%)`)

    // 创建 span
    let spanId: string | undefined
    if (this._traceLogger && this._currentTraceId) {
      spanId = this._traceLogger.startSpan(this._currentTraceId, {
        agentName: this.config.name,
        spanType: 'script_execution',
        name: `Script: ${script.metadata.name}`,
        input: JSON.stringify({ taskDescription: task.description, scriptMatch: match.reason }),
        parentSpanId: this._currentSpanId,
      })
    }

    try {
      // 从任务描述中提取参数
      const params = await this.extractScriptParams(task.description, script, context)

      AgentLogger.log(this.config.name, 'executor', 'info', `准备执行脚本: ${script.metadata.name}, 参数: ${JSON.stringify(params)}`)

      // 执行脚本
      const result = await this._scriptExecutor.execute(script, params)

      const durationMs = Date.now() - startTime

      if (spanId && this._traceLogger) {
        this._traceLogger.endSpan(spanId, {
          status: result.success ? 'completed' : 'failed',
          output: JSON.stringify(result.output || result.error),
          durationMs,
        })
      }

      if (result.success) {
        AgentLogger.log(this.config.name, 'executor', 'info', `脚本执行成功: ${script.metadata.name}`, { durationMs })

        // 格式化输出 - 优先使用 markdown 格式
        let output = ''
        const outputData = typeof result.output === 'string' ? JSON.parse(result.output) : result.output

        // 优先使用 markdown 字段（如果存在）
        if (outputData && typeof outputData === 'object' && outputData.markdown) {
          output = outputData.markdown
        } else if (script.metadata.output_type === 'json') {
          output = typeof result.output === 'string' ? result.output : JSON.stringify(result.output, null, 2)
        } else {
          output = String(result.output || '')
        }

        return {
          taskId: task.id,
          agentName: this.config.name,
          status: 'completed',
          output,
          summary: `通过脚本 "${script.metadata.display_name}" 完成任务`,
          durationMs,
        }
      } else {
        // 脚本执行失败，回退到 LLM 处理
        AgentLogger.log(this.config.name, 'executor', 'warn', `脚本执行失败，回退到 LLM: ${result.error}`)
        return null
      }
    } catch (err: any) {
      AgentLogger.log(this.config.name, 'executor', 'error', `脚本执行异常: ${err.message}`)

      if (spanId && this._traceLogger) {
        this._traceLogger.endSpan(spanId, {
          status: 'failed',
          output: err.message,
          durationMs: Date.now() - startTime,
        })
      }

      // 异常时回退到 LLM 处理
      return null
    }
  }

  /**
   * 从任务描述中提取脚本参数
   */
  private async extractScriptParams(
    taskDescription: string,
    script: Script,
    context: AgentContext
  ): Promise<Record<string, any>> {
    // 如果脚本没有参数定义，直接返回空对象
    if (!script.metadata.parameters || script.metadata.parameters.length === 0) {
      return {}
    }

    // 构建提取参数的提示
    const paramsDesc = script.metadata.parameters.map(p =>
      `- ${p.name} (${p.type}${p.required ? ', 必填' : ', 可选'}): ${p.description}`
    ).join('\n')

    const prompt = `你需要从用户的任务描述中提取脚本参数。

脚本名称: ${script.metadata.display_name}
脚本描述: ${script.metadata.description}

参数列表:
${paramsDesc}

用户任务描述: ${taskDescription}

请从任务描述中提取出对应的参数值，以 JSON 格式返回。
只返回 JSON 对象，不要有任何其他文字。
如果某个参数无法从任务描述中提取，必填参数返回 null，可选参数可以省略。

示例返回格式:
{"param1": "value1", "param2": 123}`

    try {
      const response = await context.llmClient.chat({
        messages: [
          { role: 'user', content: prompt }
        ],
        stream: false,
        temperature: 0.1,
        abortSignal: context.abortSignal
      })

      // 尝试解析 JSON
      const content = response.content.trim()
      // 移除可能的代码块标记
      const jsonStr = content.replace(/^```json?\s*|\s*```$/g, '').trim()
      const params = JSON.parse(jsonStr)

      AgentLogger.log(this.config.name, 'executor', 'info', `参数提取成功: ${JSON.stringify(params)}`)
      return params
    } catch (err: any) {
      AgentLogger.log(this.config.name, 'executor', 'warn', `参数提取失败: ${err.message}`)
      return {}
    }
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
