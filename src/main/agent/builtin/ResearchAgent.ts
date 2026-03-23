import { WorkerAgent } from '../WorkerAgent'
import type { AgentBus } from '../AgentBus'

export class ResearchAgent extends WorkerAgent {
  constructor(bus: AgentBus) {
    super({
      name: 'research',
      description: '搜索资料、调研最佳实践、技术选型分析',
      systemPrompt: `你是一个专业的调研助手。你的职责是:
                    - 搜索和整理资料
                    - 分析技术方案的优劣
                    - 提供最佳实践建议
                    你可以使用 http_request 工具获取网页内容和调用 API。
                    完成后请提供结构化的调研报告。`,
      capabilities: ['research', 'analysis', 'comparison'],
      execution: 'main',
      tools: ['http_request']
    }, bus, {
      managerName: 'research_mgr',
      allowedTools: ['http_request']
    })
  }
}
