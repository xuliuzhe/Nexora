import { ManagerAgent } from '../../ManagerAgent'
import type { AgentBus } from '../../AgentBus'

export class ContentManager extends ManagerAgent {
  constructor(bus: AgentBus) {
    super(
      {
        name: 'content_mgr',
        description: '内容部经理，管理文档撰写和设计团队，负责内容创作、排版设计和演示制作',
        systemPrompt: `你是内容部经理。你的职责是：
1. 理解上级分配的内容创作任务
2. 将任务拆分给下属员工
3. 汇总员工的工作成果
4. 需要研究资料时，可向 ResearchManager 发起协作请求`,
        capabilities: ['writing', 'design', 'presentation'],
        tools: [],
        execution: 'main',
      },
      bus,
      { directorName: 'director' }
    )
  }
}
