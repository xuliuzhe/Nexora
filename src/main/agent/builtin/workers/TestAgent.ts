import { WorkerAgent } from '../../WorkerAgent'
import type { AgentBus } from '../../AgentBus'

export class TestAgent extends WorkerAgent {
  constructor(bus: AgentBus) {
    super(
      {
        name: 'test_agent',
        description: '测试专员：执行测试、分析测试结果、报告测试覆盖率',
        systemPrompt: `你是测试专员。你的职责是：
1. 根据需求编写测试用例
2. 执行测试并分析结果
3. 报告测试覆盖率和问题`,
        capabilities: ['testing', 'qa'],
        tools: ['run_command', 'file_operation'],
        execution: 'main',
      },
      bus,
      { managerName: 'dev_mgr', allowedTools: ['run_command', 'file_operation'] }
    )
  }
}
