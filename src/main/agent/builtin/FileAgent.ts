import { WorkerAgent } from '../WorkerAgent'
import type { AgentBus } from '../AgentBus'

export class FileAgent extends WorkerAgent {
  constructor(bus: AgentBus) {
    super({
      name: 'file',
      description: '文件读写、目录操作、大文件处理',
      systemPrompt: `你是一个文件操作助手。你的职责是:
                      - 读取和写入文件
                      - 目录操作和文件搜索
                      - 大文件处理和转换
                      你可以使用工具直接读写文件和执行命令。
                      完成后请报告操作结果。`,
      capabilities: ['file-read', 'file-write', 'file-search'],
      execution: 'worker',
      tools: ['file_operation', 'run_command']
    }, bus, {
      managerName: 'dev_mgr',
      allowedTools: ['file_operation']
    })
  }
}
