import type { AgentTaskResult, AgentContext } from './types'
import type { LLMClient } from '../llm/types'

const SUMMARY_PROMPT = `你是一个任务汇总助手。下面是多个 Agent 完成任务的结果。

规则:
- 用简洁中文汇总
- 如果有失败的任务，说明原因
- 突出关键结果
- 如果有代码/文件产出，列出来`

export class TaskCollector {
  constructor(private llmClient: LLMClient) {}

  async summarize(results: AgentTaskResult[], context: AgentContext): Promise<string> {
    if (results.length === 1 && results[0].status === 'completed') {
      return results[0].output
    }

    const resultsText = results.map(r =>
      `[${r.agentName}] 状态: ${r.status}\n总结: ${r.summary}\n输出: ${r.output.slice(0, 300)}`
    ).join('\n\n---\n\n')

    const response = await this.llmClient.chat({
      messages: [
        { role: 'system', content: SUMMARY_PROMPT },
        { role: 'user', content: resultsText }
      ],
      temperature: 0.5,
      maxTokens: 1024
    })

    return response.content
  }
}
