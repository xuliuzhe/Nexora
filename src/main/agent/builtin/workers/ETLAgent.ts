import { WorkerAgent } from '../../WorkerAgent'
import type { AgentBus } from '../../AgentBus'

export class ETLAgent extends WorkerAgent {
  constructor(bus: AgentBus) {
    super(
      {
        name: 'etl_agent',
        description: '数据处理专员：数据清洗、格式转换、管道执行',
        systemPrompt: `你是数据处理专员。你的职责是：
1. 清洗和预处理原始数据
2. 进行数据格式转换和标准化
3. 执行数据处理管道，完成 ETL 任务`,
        capabilities: ['etl', 'data-processing'],
        tools: ['run_command', 'file_operation'],
        execution: 'main',
      },
      bus,
      { managerName: 'data_mgr', allowedTools: ['run_command', 'file_operation'] }
    )
  }
}
