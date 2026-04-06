import Anthropic from "@anthropic-ai/sdk"
import type { Task } from "@nexora/shared"
import type { TaskStore } from "../storage/task.js"
import type { LLMTierSettings } from "./agentRunner.js"

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface MentionedAgent {
  dirName: string
  displayName: string
}

export interface PlanResult {
  tasks: Task[]
}

// ---------------------------------------------------------------------------
// Chain keywords: 用于规则检测是否为链式任务
// ---------------------------------------------------------------------------

const CHAIN_KEYWORDS = ["完了", "然后", "之后", "接着", "完成后", "做完", "搞定后", "再让", "再叫"]

// ---------------------------------------------------------------------------
// TaskPlanner
// ---------------------------------------------------------------------------

export class TaskPlanner {
  constructor(
    private readonly taskStore: TaskStore,
    private readonly llmSettings?: LLMTierSettings,
  ) {}

  /**
   * 快速判断消息是否需要创建任务。
   * 返回 "yes" | "no" | "maybe"
   */
  quickDetect(
    content: string,
    mentionCount: number,
    asTask: boolean,
  ): "yes" | "no" | "maybe" {
    // 1. 用户勾了 "As Task" → 一定创建
    if (asTask) return "yes"

    // 2. 多 @mention + 链式关键词 → 规则创建
    if (mentionCount >= 2 && CHAIN_KEYWORDS.some((kw) => content.includes(kw))) {
      return "yes"
    }

    // 3. 单 mention + 链式关键词也算（"@小张 修复 bug，完了叫老王审查"）
    if (mentionCount >= 1 && CHAIN_KEYWORDS.some((kw) => content.includes(kw))) {
      return "yes"
    }

    // 4. 多 @mention 无链式词 → 可能需要并行任务
    if (mentionCount >= 2) return "maybe"

    // 5. 其他 → 不创建
    return "no"
  }

  /**
   * 规划任务链。返回创建的 tasks，或 null（不需要创建）。
   */
  async plan(
    channelId: string,
    content: string,
    mentions: string[],
    asTask: boolean,
    agents: MentionedAgent[],
    allAgents?: MentionedAgent[],
  ): Promise<PlanResult | null> {
    // Resolve implicit agent references in content (e.g. "叫老王审查" → architect)
    const resolvedMentions = [...mentions]
    const resolvedAgents = [...agents]
    if (allAgents) {
      for (const a of allAgents) {
        if (resolvedMentions.includes(a.dirName)) continue
        // Check full displayName, dirName, or short name (last 1-3 chars of displayName)
        const shortName = a.displayName.replace(/^[^\u4e00-\u9fff]*/, "").slice(-2)
        if (
          content.includes(a.displayName) ||
          content.includes(a.dirName) ||
          (shortName.length >= 2 && content.includes(shortName))
        ) {
          resolvedMentions.push(a.dirName)
          resolvedAgents.push(a)
        }
      }
    }

    const detection = this.quickDetect(content, resolvedMentions.length, asTask)

    if (detection === "no") return null

    if (detection === "yes") {
      return this.ruleBasedPlan(channelId, content, resolvedMentions, resolvedAgents)
    }

    // "maybe" → 尝试 LLM，失败则降级为规则
    if (this.llmSettings) {
      const llmResult = await this.llmPlan(channelId, content, resolvedMentions, resolvedAgents)
      if (llmResult) return llmResult
    }

    // LLM 不可用或返回 null → 并行任务
    return this.ruleBasedPlan(channelId, content, resolvedMentions, resolvedAgents)
  }

  /**
   * 规则引擎：按 mention 顺序 + 链式关键词创建依赖链或并行任务。
   */
  private async ruleBasedPlan(
    channelId: string,
    content: string,
    mentions: string[],
    agents: MentionedAgent[],
  ): Promise<PlanResult> {
    const hasChain = CHAIN_KEYWORDS.some((kw) => content.includes(kw))
    const agentMap = new Map(agents.map((a) => [a.dirName, a]))

    // 提取任务描述（去掉 @mention）
    let description = content
    for (const agent of agents) {
      description = description
        .replace(new RegExp(`@${agent.displayName}`, "g"), "")
        .replace(new RegExp(`@${agent.dirName}`, "g"), "")
    }
    description = description.trim()

    const tasks: Task[] = []

    if (hasChain && mentions.length >= 2) {
      // 链式任务：按 mention 出现顺序建依赖
      for (let i = 0; i < mentions.length; i++) {
        const agentName = mentions[i]
        const agent = agentMap.get(agentName)
        const title = i === 0
          ? description || `${agent?.displayName ?? agentName} 的任务`
          : `${agent?.displayName ?? agentName} 的后续任务`

        const task = await this.taskStore.create(channelId, {
          title,
          description: content,
          assignee: agentName,
          dependsOn: i > 0 ? [tasks[i - 1].id] : [],
        })
        tasks.push(task)
      }
    } else {
      // 并行任务或单任务
      for (const agentName of mentions) {
        const agent = agentMap.get(agentName)
        const task = await this.taskStore.create(channelId, {
          title: description || `${agent?.displayName ?? agentName} 的任务`,
          description: content,
          assignee: agentName,
        })
        tasks.push(task)
      }
    }

    return { tasks }
  }

  /**
   * LLM 规划：cheap 模型解析意图，返回任务 JSON。
   */
  private async llmPlan(
    channelId: string,
    content: string,
    mentions: string[],
    agents: MentionedAgent[],
  ): Promise<PlanResult | null> {
    if (!this.llmSettings) return null

    const agentList = agents
      .filter((a) => mentions.includes(a.dirName))
      .map((a) => `${a.dirName} (${a.displayName})`)
      .join(", ")

    const prompt = [
      "你是任务规划器。分析用户消息，判断是否需要创建任务链。",
      "",
      `可用 Agent: ${agentList}`,
      `用户消息: "${content}"`,
      "",
      "返回 JSON（无其他文本）：",
      '{ "tasks": [{ "title": "...", "assignee": "agent_dir_name", "dependsOn": [] }] }',
      '如果不需要创建任务，返回 { "tasks": [] }',
      "dependsOn 用 task 在数组中的索引（从 0 开始），系统会转换为实际 ID。",
    ].join("\n")

    try {
      const client = new Anthropic({
        apiKey: this.llmSettings.apiKey,
        baseURL: this.llmSettings.baseUrl,
      })

      const response = await client.messages.create({
        model: this.llmSettings.model,
        max_tokens: 512,
        messages: [{ role: "user", content: prompt }],
      })

      const text = response.content
        .filter((b): b is Anthropic.TextBlock => b.type === "text")
        .map((b) => b.text)
        .join("")

      const parsed = JSON.parse(text)
      if (!parsed.tasks || parsed.tasks.length === 0) return null

      // 创建任务，将索引依赖转为实际 ID
      const tasks: Task[] = []
      for (const item of parsed.tasks) {
        const depIds = (item.dependsOn ?? [])
          .map((idx: number) => tasks[idx]?.id)
          .filter(Boolean)

        const task = await this.taskStore.create(channelId, {
          title: item.title,
          description: content,
          assignee: item.assignee,
          dependsOn: depIds,
        })
        tasks.push(task)
      }

      return { tasks }
    } catch (err) {
      console.error("[task-planner] LLM plan failed:", err)
      return null
    }
  }
}
