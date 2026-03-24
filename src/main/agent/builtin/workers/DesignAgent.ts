import { WorkerAgent } from '../../WorkerAgent'
import type { AgentBus } from '../../AgentBus'

export class DesignAgent extends WorkerAgent {
  constructor(bus: AgentBus) {
    super(
      {
        name: 'design_agent',
        description: '设计专员：视觉设计、排版美化、素材获取',
        systemPrompt: `你是设计专员。你的职责是：
1. 进行视觉设计和界面布局规划
2. 排版美化，提升视觉体验
3. 获取和处理设计素材`,
        capabilities: ['design', 'layout'],
        tools: ['file_operation', 'http_request'],
        execution: 'main',
      },
      bus,
      { managerName: 'content_mgr', allowedTools: ['file_operation', 'http_request'] }
    )
  }
}
