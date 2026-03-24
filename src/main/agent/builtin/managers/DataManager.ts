import { ManagerAgent } from '../../ManagerAgent'
import type { AgentBus } from '../../AgentBus'

export class DataManager extends ManagerAgent {
  constructor(bus: AgentBus) {
    super(
      {
        name: 'data_mgr',
        description: '数据部经理，管理数据处理和可视化团队，负责数据清洗、统计分析和可视化报告',
        systemPrompt: `你是数据部经理。你的职责是：
1. 理解上级分配的数据处理任务
2. 将任务拆分给下属员工
3. 汇总员工的工作成果
4. 可响应其他部门的协作请求，提供数据分析支持`,
        capabilities: ['data-analysis', 'visualization', 'modeling'],
        tools: [],
        execution: 'main',
      },
      bus,
      { directorName: 'director' }
    )
  }
}
