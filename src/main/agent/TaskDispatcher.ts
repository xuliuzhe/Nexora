import type { AgentTask, AgentContext } from './types'
import type { LLMClient } from '../llm/types'
import type { AgentRegistry } from './AgentRegistry'
import { randomUUID } from 'crypto'
import { createChildLogger } from '../logger'

const log = createChildLogger('dispatcher')

const DISPATCH_PROMPT = `你是一个任务调度器。分析用户需求，拆分为子任务并分配给合适的 Agent。

可用 Agent:
{agents}

输出严格 JSON:
{
  "analysis": "对需求的理解",
  "tasks": [
    {
      "type": "agent名称",
      "description": "具体任务描述",
      "priority": 1-10,
      "dependsOn": []
    }
  ]
}

规则:
- 尽量将任务拆细，每个 Agent 专注一件事
- 标注依赖关系（dependsOn 填数组索引号 0-based）
- 简单任务只需一个 Agent
- priority 越大优先级越高`

export class TaskDispatcher {
  constructor(
    private registry: AgentRegistry,
    private routerClient: LLMClient
  ) {}

  async dispatch(userMessage: string, context: AgentContext): Promise<AgentTask[]> {
    const agents = this.registry.list()
    const prompt = DISPATCH_PROMPT.replace('{agents}',
      agents.map(a => `- ${a.name}: ${a.description} (能力: ${a.capabilities.join(', ')})`).join('\n')
    )

    const response = await this.routerClient.chat({
      messages: [
        { role: 'system', content: prompt },
        { role: 'user', content: userMessage }
      ],
      temperature: 0.3,
      maxTokens: 512
    })

    try {
      const parsed = JSON.parse(this.extractJson(response.content))
      const taskIds: string[] = []

      const tasks = parsed.tasks.map((t: any, index: number) => {
        const id = randomUUID()
        taskIds.push(id)
        return {
          id,
          type: t.type,
          description: t.description,
          input: {},
          priority: t.priority ?? 5,
          dependsOn: (t.dependsOn ?? []).map((i: number) => taskIds[i]).filter(Boolean)
        } satisfies AgentTask
      })

      log.info({ taskCount: tasks.length, analysis: parsed.analysis }, 'Tasks dispatched')
      return tasks
    } catch (err) {
      log.warn({ err }, 'Task dispatch parse failed, creating single task')
      return [{
        id: randomUUID(),
        type: this.registry.getDefault()?.config.name ?? 'coding',
        description: userMessage,
        input: {},
        priority: 5
      }]
    }
  }

  private extractJson(text: string): string {
    const match = text.match(/\{[\s\S]*\}/)
    return match ? match[0] : '{}'
  }
}
