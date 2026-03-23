import { ManagerAgent } from '../../ManagerAgent'
import type { AgentBus } from '../../AgentBus'

export class ResearchManager extends ManagerAgent {
  constructor(bus: AgentBus) {
    super(
      {
        name: 'research_mgr',
        description: '研究部经理，管理信息搜集和分析团队，负责竞品调研、数据采集和研究报告',
        systemPrompt: `你是研究部经理。你的职责是：
1. 理解上级分配的研究任务
2. 将任务拆分给下属员工
3. 汇总员工的工作成果
4. 需要数据分析时，可向 DataManager 发起协作请求`,
        capabilities: ['research', 'analysis', 'report'],
        tools: [],
        execution: 'main',
      },
      bus,
      { directorName: 'director' }
    )
  }
}
