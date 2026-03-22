import type { LLMClient } from '../llm/types'
import { createChildLogger } from '../logger'

const log = createChildLogger('memory-summarizer')

const SUMMARIZE_PROMPT = `请对以下 Agent 任务结果生成结构化记忆条目。

输出 JSON:
{
  "category": "summary|preference|knowledge|experience",
  "content": "简洁的记忆内容(50字以内)",
  "keywords": "逗号分隔关键词",
  "importance": 1-10
}

规则:
- category 根据内容类型选择
- content 必须简洁，只保留关键信息
- keywords 用于全文检索，包含核心术语
- importance 根据对用户未来的价值评分`

export class MemorySummarizer {
  constructor(private llmClient: LLMClient) {}

  async summarizeTaskResult(agentOutput: string, taskDescription: string): Promise<{
    category: string; content: string; keywords: string; importance: number
  }> {
    try {
      const response = await this.llmClient.chat({
        messages: [
          { role: 'system', content: SUMMARIZE_PROMPT },
          { role: 'user', content: `任务: ${taskDescription}\n结果: ${agentOutput.slice(0, 500)}` }
        ],
        temperature: 0.3,
        maxTokens: 256
      })

      const match = response.content.match(/\{[\s\S]*\}/)
      if (match) {
        const parsed = JSON.parse(match[0])
        return {
          category: parsed.category ?? 'summary',
          content: parsed.content ?? agentOutput.slice(0, 200),
          keywords: parsed.keywords ?? '',
          importance: Math.min(10, Math.max(1, parsed.importance ?? 5))
        }
      }
    } catch (err) {
      log.warn({ err }, 'Memory summarization failed')
    }

    return {
      category: 'summary',
      content: agentOutput.slice(0, 200),
      keywords: '',
      importance: 5
    }
  }

  async compressMemories(memories: string[]): Promise<string> {
    const response = await this.llmClient.chat({
      messages: [
        { role: 'system', content: '请将以下多条记忆合并压缩为一条精炼的记忆，保留关键信息:' },
        { role: 'user', content: memories.join('\n---\n') }
      ],
      temperature: 0.3
    })
    return response.content
  }
}
