import { BaseAgent } from './BaseAgent'
import { FaultHandler } from './FaultHandler'
import { createChildLogger } from '../logger'
import { AgentLogger } from './AgentLogger'
import type { AgentConfig, AgentContext, AgentTask, AgentTaskResult } from './types'
import type { AgentBus } from './AgentBus'

const log = createChildLogger('worker-agent')

export interface WorkerAgentOptions {
  managerName: string
  allowedTools: string[]
  /** 每次执行的超时毫秒数，默认 300_000（5 分钟） */
  timeoutMs?: number
}

export class WorkerAgent extends BaseAgent {
  public readonly managerName: string
  public readonly allowedTools: string[]
  public readonly layer = 'worker' as const
  public readonly timeoutMs: number

  constructor(config: AgentConfig, bus: AgentBus, options: WorkerAgentOptions) {
    super(config, bus)
    this.managerName = options.managerName
    this.allowedTools = options.allowedTools
    this.timeoutMs = options.timeoutMs ?? 300_000
  }

  /**
   * 覆盖 execute，加入重试 + 超时容错：
   * - 超时：单次 run() 不超过 timeoutMs（超时抛出 TimeoutError）
   * - 重试：run() 抛出时最多重试 2 次，然后再调用一次 super.execute
   *
   * 实现说明：
   * BaseAgent.execute 本身会捕获所有错误并返回 failed status，不会 throw。
   * 因此我们在 run() 层面包裹超时（run 会 throw），BaseAgent 的 catch 转为 failed。
   * 然后在外层通过重试逻辑直接调用 super.execute（最终 failed 则视为失败）。
   *
   * 具体做法：先尝试带超时的 run()，若超时或失败则重试整个 super.execute 流程。
   */
  async execute(task: AgentTask, context: AgentContext): Promise<AgentTaskResult> {
    AgentLogger.log(this.config.name, 'executor', 'info', `开始工作: ${task.description.slice(0, 80)}`)
    return FaultHandler.withRetry(
      () =>
        FaultHandler.withTimeout(
          () => this.runWithFaultCheck(task, context),
          this.timeoutMs
        ),
      {
        maxRetries: 2,
        timeoutMs: this.timeoutMs,
        onRetry: (attempt, error) => {
          AgentLogger.log(this.config.name, 'executor', 'warn', `重试第 ${attempt} 次: ${error.message}`)
          log.warn(
            { taskId: task.id, agent: this.config.name, attempt, error: error.message },
            'WorkerAgent 执行失败，准备重试'
          )
        }
      }
    )
  }

  /**
   * 执行 super.execute，若返回 failed status 则抛出 Error 以触发重试逻辑。
   * TimeoutError 会从 withTimeout 直接抛出，绕过此方法。
   */
  private async runWithFaultCheck(task: AgentTask, context: AgentContext): Promise<AgentTaskResult> {
    const result = await super.execute(task, context)
    if (result.status === 'failed') {
      AgentLogger.log(this.config.name, 'executor', 'error', `执行失败: ${result.output?.slice(0, 100) || '未知错误'}`)
      throw new Error(result.output || '任务执行失败')
    }
    return result
  }

  // Override resolveTools to filter by allowedTools
  // ToolDefinition structure is { type: 'function', function: { name, ... } }
  // so we filter by t.function.name
  protected resolveTools(context: AgentContext) {
    const allTools = super.resolveTools(context)
    return allTools.filter(t => this.allowedTools.includes(t.function.name))
  }
}
