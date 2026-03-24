import { WorkerAgent } from '../../WorkerAgent'
import type { AgentBus } from '../../AgentBus'

export class VizAgent extends WorkerAgent {
  constructor(bus: AgentBus) {
    super(
      {
        name: 'viz_agent',
        description: '可视化专员：图表生成、数据可视化、仪表盘制作',
        systemPrompt: `你是可视化专员。你的职责是：
1. 根据数据生成各类图表
2. 制作数据可视化报告
3. 构建数据仪表盘，直观呈现关键指标`,
        capabilities: ['visualization', 'charting'],
        tools: ['run_command', 'file_operation'],
        execution: 'main',
      },
      bus,
      { managerName: 'data_mgr', allowedTools: ['run_command', 'file_operation'] }
    )
  }
}
