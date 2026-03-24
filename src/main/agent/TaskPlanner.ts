import type { LLMClient } from '../llm/types'
import type { AgentContext } from './types'
import type { ManagerAgent } from './ManagerAgent'
import { AgentLogger } from './AgentLogger'

export interface TaskStep {
  id: string
  description: string
  assignTo: string         // manager name
  dependsOn: string[]      // step IDs this depends on
  priority: 'high' | 'medium' | 'low'
  expectedOutput: string
}

export interface TaskPlan {
  goal: string
  steps: TaskStep[]
}

export interface StepResult {
  stepId: string
  status: 'completed' | 'failed'
  output: string
  agentName: string
  durationMs: number
  tokenUsage: { prompt: number; completion: number }
}

export class TaskPlanner {
  constructor(
    private llmClient: LLMClient,
    private managers: Map<string, ManagerAgent>
  ) {}

  async createPlan(userRequest: string, context: AgentContext): Promise<TaskPlan> {
    AgentLogger.log('director', 'director', 'info', `TaskPlanner: 正在为 "${userRequest.substring(0, 80)}" 生成计划...`)
    const managerList = Array.from(this.managers.keys())
    const managersDescription = managerList.join(', ')

    const systemPrompt = `You are a task planning assistant. Decompose the user's request into a structured plan with dependency-aware steps.

Available managers: ${managersDescription}

Return a JSON object with this structure:
{
  "goal": "brief description of overall goal",
  "steps": [
    {
      "id": "step-1",
      "description": "what this step does",
      "assignTo": "manager name from available managers",
      "dependsOn": [],
      "priority": "high" | "medium" | "low",
      "expectedOutput": "what this step should produce"
    }
  ]
}

Rules:
- Each step's "assignTo" must be one of the available managers
- "dependsOn" contains step ids that must complete before this step starts
- Return only valid JSON, no markdown`

    const userMessage = `User request: ${userRequest}`

    const response = await this.llmClient.chat({
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: userMessage }
      ],
      temperature: 0.2
    })

    const jsonText = this.extractJson(response.content)
    const parsed = JSON.parse(jsonText) as TaskPlan
    this.validatePlan(parsed)
    return parsed
  }

  async replan(
    originalPlan: TaskPlan,
    completedResults: StepResult[],
    failedStep: TaskStep,
    failureReason: string
  ): Promise<TaskPlan> {
    const managerList = Array.from(this.managers.keys())
    const managersDescription = managerList.join(', ')

    const completedSummary = completedResults
      .map(r => `- Step ${r.stepId}: ${r.status} — ${r.output}`)
      .join('\n')

    const systemPrompt = `You are a task planning assistant. A previous plan has partially failed and needs revision.

Available managers: ${managersDescription}

Return a revised JSON plan with this structure:
{
  "goal": "brief description of overall goal",
  "steps": [
    {
      "id": "step-1",
      "description": "what this step does",
      "assignTo": "manager name from available managers",
      "dependsOn": [],
      "priority": "high" | "medium" | "low",
      "expectedOutput": "what this step should produce"
    }
  ]
}

Rules:
- Each step's "assignTo" must be one of the available managers
- "dependsOn" contains step ids that must complete before this step starts
- Do not repeat steps that already completed successfully
- Return only valid JSON, no markdown`

    const userMessage = `Original goal: ${originalPlan.goal}

Completed steps:
${completedSummary || '(none)'}

Failed step: ${failedStep.id} — ${failedStep.description}
Failure reason: ${failureReason}

Please create a revised plan to recover from this failure and complete the original goal.`

    const response = await this.llmClient.chat({
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: userMessage }
      ],
      temperature: 0.2
    })

    const jsonText = this.extractJson(response.content)
    const parsed = JSON.parse(jsonText) as TaskPlan
    this.validatePlan(parsed)
    return parsed
  }

  private validatePlan(plan: TaskPlan): void {
    if (!plan || !Array.isArray(plan.steps)) {
      throw new Error('Invalid plan: missing steps array')
    }

    const knownManagers = Array.from(this.managers.keys())

    for (const step of plan.steps) {
      if (!knownManagers.includes(step.assignTo)) {
        throw new Error(
          `Invalid plan: step "${step.id}" assigns to unknown manager "${step.assignTo}". ` +
          `Known managers: ${knownManagers.join(', ')}`
        )
      }
    }
  }

  private extractJson(text: string): string {
    // Strip markdown code blocks if present
    const codeBlockMatch = text.match(/```(?:json)?\s*([\s\S]*?)```/)
    if (codeBlockMatch) {
      return codeBlockMatch[1].trim()
    }

    // Try to extract a JSON object directly from the text
    const jsonMatch = text.match(/\{[\s\S]*\}/)
    if (jsonMatch) {
      return jsonMatch[0]
    }

    // Return as-is and let JSON.parse throw if invalid
    return text.trim()
  }
}
