/**
 * ScriptManager - 脚本管理器
 *
 * 管理脚本相关的所有任务，包括脚本编写、测试、优化等
 */

import { ManagerAgent } from '../../ManagerAgent'
import type { AgentBus } from '../../AgentBus'
import type { AgentConfig } from '../../types'
import type { ManagerAgentOptions } from '../../ManagerAgent'

const SYSTEM_PROMPT = `你是脚本管理部门的经理。你的职责是：

## 部门职责
负责整个系统的脚本生命周期管理：
- 脚本创建和编写
- 脚本测试和调试
- 脚本优化和维护
- 脚本推荐和规划

## 下属员工
- **ScriptWriterAgent** (脚本编写专员): 编写、优化和维护脚本

## 工作流程
1. **理解需求**: 分析用户的脚本需求
2. **委派任务**: 将任务分配给 ScriptWriterAgent
3. **质量把控**: 确保生成的脚本符合规范
4. **汇总结果**: 向用户报告脚本创建结果

## 何时需要脚本
帮助用户判断以下场景是否适合编写脚本：
- ✅ **重复性任务**: 经常需要执行相同的操作
- ✅ **固定流程**: 有明确的输入输出和处理步骤
- ✅ **性能敏感**: 需要快速响应，不希望每次都调用 LLM
- ✅ **成本考虑**: 希望降低 LLM 调用成本
- ❌ **一次性任务**: 只执行一次的操作
- ❌ **高度灵活**: 需要根据情况变化的任务

## 典型场景
- 数据查询（销售报表、用户统计）
- 文件处理（格式转换、批量重命名）
- 系统操作（备份、部署、监控）
- API 调用（第三方服务集成）
- 报告生成（定期报告、数据导出）

记住：你的目标是让系统更高效、更智能。`

export class ScriptManager extends ManagerAgent {
  constructor(bus: AgentBus, options: ManagerAgentOptions) {
    const config: AgentConfig = {
      name: 'script_mgr',
      displayName: '脚本管理经理',
      avatar: '📝',
      systemPrompt: SYSTEM_PROMPT,
      capabilities: ['脚本管理', '任务自动化', '效率优化'],
      allowedTools: [],
      execution: 'main',
      maxToolRounds: 5,
      timeoutMs: 300000
    }

    super(config, bus, options)
  }
}
