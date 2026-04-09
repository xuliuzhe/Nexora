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

/** Step in a detailed plan */
export interface PlanStep {
  title: string
  description: string
  assignee?: string
  acceptanceCriteria?: string[]
  estimatedMinutes?: number
}

/** Result from detailed planning */
export interface DetailedPlanResult {
  goal: string
  steps: PlanStep[]
  totalEstimatedMinutes: number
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
    const implicitMentions: string[] = []
    const implicitAgents: MentionedAgent[] = []
    if (allAgents) {
      for (const a of allAgents) {
        if (mentions.includes(a.dirName)) continue
        const shortName = a.displayName.replace(/^[^\u4e00-\u9fff]*/, "").slice(-2)
        // 检查 shortName 是否是其他 Agent displayName 的子串（避免"专家"匹配"跨境电商运营专家"）
        const shortNameIsSubstringOfOther =
          shortName.length >= 2 &&
          allAgents.some(
            (other) =>
              other.dirName !== a.dirName &&
              other.displayName.length > shortName.length &&
              other.displayName.endsWith(shortName) &&
              content.includes(other.displayName),
          )
        if (
          content.includes(a.displayName) ||
          content.includes(a.dirName) ||
          (shortName.length >= 2 && !shortNameIsSubstringOfOther && content.includes(shortName))
        ) {
          implicitMentions.push(a.dirName)
          implicitAgents.push(a)
        }
      }
    }

    // Explicit @mentions first, implicit references after
    const resolvedMentions = [...mentions, ...implicitMentions]
    const resolvedAgents = [...agents, ...implicitAgents]

    const detection = this.quickDetect(content, resolvedMentions.length, asTask)

    if (detection === "no") return null

    if (detection === "yes") {
      return this.ruleBasedPlan(
        channelId, content, mentions, implicitMentions, resolvedAgents,
      )
    }

    if (this.llmSettings) {
      const llmResult = await this.llmPlan(channelId, content, resolvedMentions, resolvedAgents)
      if (llmResult) return llmResult
    }

    return this.ruleBasedPlan(
      channelId, content, mentions, implicitMentions, resolvedAgents,
    )
  }

  /**
   * 规则引擎：显式 @mention 先执行，隐式引用作为下游依赖。
   */
  private async ruleBasedPlan(
    channelId: string,
    content: string,
    explicitMentions: string[],
    implicitMentions: string[],
    agents: MentionedAgent[],
  ): Promise<PlanResult> {
    const agentMap = new Map(agents.map((a) => [a.dirName, a]))

    // Clean description
    let description = content
    for (const agent of agents) {
      description = description
        .replace(new RegExp(`@${agent.displayName}`, "g"), "")
        .replace(new RegExp(`@${agent.dirName}`, "g"), "")
    }
    description = description.trim()

    const tasks: Task[] = []

    // Phase 1: Explicit @mentions — these run first
    // If multiple explicit mentions, they run in parallel (no deps between them)
    for (const agentName of explicitMentions) {
      const agent = agentMap.get(agentName)
      const task = await this.taskStore.create(channelId, {
        title: description || `${agent?.displayName ?? agentName} 的任务`,
        description: content,
        assignee: agentName,
      })
      tasks.push(task)
    }

    // Phase 2: Implicit references — these depend on all explicit tasks
    if (implicitMentions.length > 0) {
      const explicitTaskIds = tasks.map((t) => t.id)
      for (const agentName of implicitMentions) {
        const agent = agentMap.get(agentName)
        const task = await this.taskStore.create(channelId, {
          title: `${agent?.displayName ?? agentName} 的后续任务`,
          description: content,
          assignee: agentName,
          dependsOn: explicitTaskIds,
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

  // ---------------------------------------------------------------------------
  // Detailed Step Planning (Hermes-style bite-sized tasks)
  // ---------------------------------------------------------------------------

  /**
   * Generate a detailed step-by-step plan for a complex task.
   * Each step is designed to be completable in 2-5 minutes.
   *
   * @param goal - The high-level goal to achieve
   * @param context - Additional context (file paths, constraints, etc.)
   * @param agents - Available agents for assignment
   * @returns Detailed plan with steps, or null if planning fails
   */
  async planDetailed(
    goal: string,
    context?: string,
    agents?: MentionedAgent[],
  ): Promise<DetailedPlanResult | null> {
    if (!this.llmSettings) {
      console.log("[task-planner] No LLM settings, using simple plan")
      return this.simpleDetailedPlan(goal, context)
    }

    const agentList = agents?.map((a) => `${a.dirName} (${a.displayName})`).join(", ") ?? "none"

    const prompt = `你是一个任务分解专家。将复杂任务拆分为具体的、可执行的小步骤。

## 任务目标
${goal}

${context ? `## 上下文\n${context}\n` : ""}
## 可用 Agent
${agentList}

## 要求
1. 每个步骤应在 2-5 分钟内可完成
2. 步骤要具体，包含明确的操作（如"在 src/auth.ts 中添加..."）
3. 包含验收标准（如何验证步骤完成）
4. 按依赖顺序排列

## 输出格式
返回 JSON（无其他文本）：
{
  "goal": "原始目标",
  "steps": [
    {
      "title": "步骤标题（动词开头，如'创建'、'添加'、'修改'）",
      "description": "详细描述，包含具体文件路径和代码位置",
      "assignee": "agent_dir_name 或 null",
      "acceptanceCriteria": ["验收标准1", "验收标准2"],
      "estimatedMinutes": 3
    }
  ],
  "totalEstimatedMinutes": 15
}`

    try {
      const client = new Anthropic({
        apiKey: this.llmSettings.apiKey,
        baseURL: this.llmSettings.baseUrl,
      })

      const response = await client.messages.create({
        model: this.llmSettings.model,
        max_tokens: 2048,
        messages: [{ role: "user", content: prompt }],
      })

      const text = response.content
        .filter((b): b is Anthropic.TextBlock => b.type === "text")
        .map((b) => b.text)
        .join("")

      // Extract JSON from response (handle markdown code blocks)
      const jsonMatch = text.match(/\{[\s\S]*\}/)
      if (!jsonMatch) {
        console.error("[task-planner] No JSON found in response")
        return this.simpleDetailedPlan(goal, context)
      }

      const parsed = JSON.parse(jsonMatch[0]) as DetailedPlanResult

      // Validate structure
      if (!parsed.steps || !Array.isArray(parsed.steps)) {
        console.error("[task-planner] Invalid plan structure")
        return this.simpleDetailedPlan(goal, context)
      }

      console.log(
        `[task-planner] Generated detailed plan: ${parsed.steps.length} steps, ~${parsed.totalEstimatedMinutes}min`,
      )

      return parsed
    } catch (err) {
      console.error("[task-planner] Detailed planning failed:", err)
      return this.simpleDetailedPlan(goal, context)
    }
  }

  /**
   * Create tasks from a detailed plan.
   */
  async createTasksFromPlan(
    channelId: string,
    plan: DetailedPlanResult,
  ): Promise<Task[]> {
    const tasks: Task[] = []
    let prevTaskId: string | undefined

    for (const step of plan.steps) {
      const task = await this.taskStore.create(channelId, {
        title: step.title,
        description: step.description,
        assignee: step.assignee,
        acceptanceCriteria: step.acceptanceCriteria,
        dependsOn: prevTaskId ? [prevTaskId] : [],
      })
      tasks.push(task)
      prevTaskId = task.id
    }

    return tasks
  }

  /**
   * Fallback: simple detailed plan without LLM.
   */
  private simpleDetailedPlan(goal: string, context?: string): DetailedPlanResult {
    return {
      goal,
      steps: [
        {
          title: "分析需求",
          description: `分析任务需求：${goal}${context ? `\n上下文：${context}` : ""}`,
          estimatedMinutes: 2,
        },
        {
          title: "实现功能",
          description: `实现：${goal}`,
          estimatedMinutes: 10,
        },
        {
          title: "验证结果",
          description: "验证实现是否满足需求",
          acceptanceCriteria: ["功能正常工作", "无明显错误"],
          estimatedMinutes: 3,
        },
      ],
      totalEstimatedMinutes: 15,
    }
  }
}
