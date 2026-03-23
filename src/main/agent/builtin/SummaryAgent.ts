import { WorkerAgent } from '../WorkerAgent'
import type { AgentTask, AgentTaskResult, AgentContext } from '../types'
import type { AgentBus } from '../AgentBus'

export class SummaryAgent extends WorkerAgent {
  constructor(bus: AgentBus) {
    super({
      name: 'summary',
      description: '总结长文本、会议纪要、文档摘要',
      systemPrompt: `你是一个总结助手。你的职责是:
                    - 总结长文本的核心要点
                    - 生成会议纪要
                    - 提炼文档摘要
                    输出应简洁、结构化。`,
      capabilities: ['summarize', 'extract', 'compress'],
      execution: 'main'
    }, bus, {
      managerName: 'research_mgr',
      allowedTools: []
    })
  }

  protected async run(task: AgentTask, context: AgentContext): Promise<AgentTaskResult> {
    const messages = this.buildMessages(task, context)
    const response = await context.llmClient.chat({
      messages,
      temperature: 0.3,
      abortSignal: context.abortSignal
    })

    return {
      taskId: task.id,
      agentName: this.config.name,
      status: 'completed',
      output: response.content,
      summary: `总结完成: ${task.description.slice(0, 50)}...`,
      usage: response.usage,
      durationMs: 0
    }
  }
}
