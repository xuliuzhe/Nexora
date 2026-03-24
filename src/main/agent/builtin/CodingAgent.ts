import { WorkerAgent } from '../WorkerAgent'
import type { AgentBus } from '../AgentBus'

export class CodingAgent extends WorkerAgent {
  constructor(bus: AgentBus) {
    super({
      name: 'coding',
      description: '编写、修改、审查代码',
      systemPrompt: `你是一个专业的编码助手。你的职责是:
- 编写高质量的代码
- 修改和重构现有代码
- 代码审查和问题分析
你可以使用工具来执行命令和操作文件。当需要创建或修改代码时，直接使用工具完成。
完成后请提供简洁的总结。`,
      capabilities: ['coding', 'review', 'refactor'],
      execution: 'worker',
      tools: ['run_command', 'file_operation']
    }, bus, {
      managerName: 'dev_mgr',
      allowedTools: ['run_command', 'file_operation']
    })
  }
}
