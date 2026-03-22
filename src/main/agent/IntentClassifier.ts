import type { LLMClient } from '../llm/types'
import { createChildLogger } from '../logger'

const log = createChildLogger('intent')

export type IntentType = 'quick_answer' | 'single_agent' | 'multi_agent'

export interface IntentResult {
  type: IntentType
  agentName?: string
  confidence: number
  reasoning: string
}

const INTENT_PROMPT = `你是一个意图分类器。分析用户消息，判断需要哪种处理方式。

输出 JSON:
{
  "type": "quick_answer" | "single_agent" | "multi_agent",
  "agentName": "agent名称(仅 single_agent 时)",
  "confidence": 0.0-1.0,
  "reasoning": "判断理由"
}

规则:
- quick_answer: 简单闲聊、问候、常识问答、不需要工具/文件操作
- single_agent: 明确属于某个 Agent 的任务（编码、文件操作、调研等）
- multi_agent: 复杂任务需要多个 Agent 协作

可用 Agent: {agents}`

export class IntentClassifier {
  private routerClient: LLMClient
  private agentDescriptions: string

  constructor(routerClient: LLMClient, agentDescriptions: string) {
    this.routerClient = routerClient
    this.agentDescriptions = agentDescriptions
  }

  async classify(message: string): Promise<IntentResult> {
    try {
      const response = await this.routerClient.chat({
        messages: [
          { role: 'system', content: INTENT_PROMPT.replace('{agents}', this.agentDescriptions) },
          { role: 'user', content: message }
        ],
        temperature: 0.1,
        maxTokens: 256
      })

      const match = response.content.match(/\{[\s\S]*\}/)
      if (match) {
        const parsed = JSON.parse(match[0])
        log.debug({ intent: parsed.type, agent: parsed.agentName }, 'Intent classified')
        return parsed
      }
    } catch (err) {
      log.warn({ err }, 'Intent classification failed, defaulting to single_agent')
    }

    return { type: 'single_agent', confidence: 0.5, reasoning: 'classification failed' }
  }
}
