import { ManagerAgent } from '../../ManagerAgent'
import type { AgentBus } from '../../AgentBus'

export class DevManager extends ManagerAgent {
  constructor(bus: AgentBus) {
    super(
      {
        name: 'dev_mgr',
        description: '开发部经理，管理代码开发和测试团队，负责功能开发、代码审查和部署发布',
        systemPrompt: `你是开发部经理。你的职责是：
1. 理解上级分配的开发任务
2. 将任务拆分给下属员工
3. 汇总员工的工作成果
4. 需要数据支持时，可向 DataManager 发起协作请求`,
        capabilities: ['coding', 'testing', 'deployment'],
        tools: [],
        execution: 'main',
      },
      bus,
      { directorName: 'director' }
    )
  }
}
