import { describe, it, expect, vi, beforeEach } from 'vitest'
import { TaskPlanner } from '../../../src/main/agent/TaskPlanner'
import type { TaskPlan, TaskStep, StepResult } from '../../../src/main/agent/TaskPlanner'
import type { LLMClient, LLMResponse } from '../../../src/main/llm/types'
import type { AgentContext } from '../../../src/main/agent/types'

// ────────────────────────────────────────────
// Helpers
// ────────────────────────────────────────────

function makeLLMClient(content: string): LLMClient {
  return {
    provider: 'test',
    chat: vi.fn().mockResolvedValue({
      content,
      model: 'test-model',
      usage: { promptTokens: 100, completionTokens: 50 },
      finishReason: 'stop'
    } satisfies LLMResponse),
    chatStream: vi.fn()
  }
}

function makeContext(): AgentContext {
  return {
    userId: 'user-1',
    workspaceId: 'ws-1',
    conversationId: 'conv-1',
    llmClient: makeLLMClient(''),
    memories: []
  }
}

/** Build a minimal managers map with the given names */
function makeManagers(names: string[]): Map<string, any> {
  const map = new Map<string, any>()
  for (const name of names) {
    map.set(name, { config: { name } })
  }
  return map
}

function makeValidPlanJson(
  goal = 'accomplish the task',
  managers: string[] = ['coding', 'research']
): string {
  const plan: TaskPlan = {
    goal,
    steps: [
      {
        id: 'step-1',
        description: 'Research the topic',
        assignTo: managers[0] ?? 'coding',
        dependsOn: [],
        priority: 'high',
        expectedOutput: 'Research summary'
      },
      {
        id: 'step-2',
        description: 'Implement the solution',
        assignTo: managers[1] ?? managers[0] ?? 'coding',
        dependsOn: ['step-1'],
        priority: 'medium',
        expectedOutput: 'Working implementation'
      }
    ]
  }
  return JSON.stringify(plan)
}

// ────────────────────────────────────────────
// Tests
// ────────────────────────────────────────────

describe('TaskPlanner', () => {
  let managers: Map<string, any>

  beforeEach(() => {
    managers = makeManagers(['coding', 'research'])
  })

  // ── createPlan ──────────────────────────────

  describe('createPlan', () => {
    it('returns a valid TaskPlan from LLM JSON response', async () => {
      const planJson = makeValidPlanJson('build a web app', ['coding', 'research'])
      const client = makeLLMClient(planJson)
      const planner = new TaskPlanner(client, managers)

      const plan = await planner.createPlan('build a web app', makeContext())

      expect(plan.goal).toBe('build a web app')
      expect(plan.steps).toHaveLength(2)
      expect(plan.steps[0].id).toBe('step-1')
      expect(plan.steps[0].assignTo).toBe('coding')
      expect(plan.steps[1].dependsOn).toContain('step-1')
    })

    it('calls LLMClient.chat with the user request in the messages', async () => {
      const planJson = makeValidPlanJson('write tests', ['coding', 'research'])
      const client = makeLLMClient(planJson)
      const planner = new TaskPlanner(client, managers)

      await planner.createPlan('write tests', makeContext())

      expect(client.chat).toHaveBeenCalledOnce()
      const callArg = (client.chat as ReturnType<typeof vi.fn>).mock.calls[0][0]
      expect(callArg).toHaveProperty('messages')
      const userMsg = callArg.messages.find((m: any) => m.role === 'user')
      expect(userMsg?.content).toContain('write tests')
    })

    it('includes available manager names in the system prompt', async () => {
      const planJson = makeValidPlanJson('test', ['coding', 'research'])
      const client = makeLLMClient(planJson)
      const planner = new TaskPlanner(client, managers)

      await planner.createPlan('test query', makeContext())

      const callArg = (client.chat as ReturnType<typeof vi.fn>).mock.calls[0][0]
      const systemMsg = callArg.messages.find((m: any) => m.role === 'system')
      expect(systemMsg?.content).toContain('coding')
      expect(systemMsg?.content).toContain('research')
    })

    it('handles LLM response wrapped in markdown JSON code block', async () => {
      const plan: TaskPlan = {
        goal: 'markdown plan',
        steps: [
          {
            id: 'step-1',
            description: 'do something',
            assignTo: 'coding',
            dependsOn: [],
            priority: 'low',
            expectedOutput: 'output'
          }
        ]
      }
      const wrapped = '```json\n' + JSON.stringify(plan) + '\n```'
      const client = makeLLMClient(wrapped)
      const planner = new TaskPlanner(client, managers)

      const result = await planner.createPlan('do something', makeContext())

      expect(result.goal).toBe('markdown plan')
      expect(result.steps[0].assignTo).toBe('coding')
    })

    it('handles LLM response wrapped in plain markdown code block', async () => {
      const plan: TaskPlan = {
        goal: 'plain block plan',
        steps: [
          {
            id: 'step-1',
            description: 'do something',
            assignTo: 'research',
            dependsOn: [],
            priority: 'medium',
            expectedOutput: 'result'
          }
        ]
      }
      const wrapped = '```\n' + JSON.stringify(plan) + '\n```'
      const client = makeLLMClient(wrapped)
      const planner = new TaskPlanner(client, managers)

      const result = await planner.createPlan('do something', makeContext())

      expect(result.goal).toBe('plain block plan')
    })

    it('handles LLM response with JSON embedded in surrounding text', async () => {
      const plan: TaskPlan = {
        goal: 'embedded plan',
        steps: [
          {
            id: 'step-1',
            description: 'step',
            assignTo: 'coding',
            dependsOn: [],
            priority: 'high',
            expectedOutput: 'output'
          }
        ]
      }
      const withText = 'Here is the plan:\n' + JSON.stringify(plan) + '\nEnd of plan.'
      const client = makeLLMClient(withText)
      const planner = new TaskPlanner(client, managers)

      const result = await planner.createPlan('something', makeContext())
      expect(result.goal).toBe('embedded plan')
    })

    it('throws when LLM returns invalid JSON', async () => {
      const client = makeLLMClient('not valid json at all')
      const planner = new TaskPlanner(client, managers)

      await expect(planner.createPlan('something', makeContext())).rejects.toThrow()
    })
  })

  // ── validatePlan (via createPlan) ───────────

  describe('validation', () => {
    it('throws when a step assignTo is not a known manager', async () => {
      const badPlan: TaskPlan = {
        goal: 'do stuff',
        steps: [
          {
            id: 'step-1',
            description: 'do thing',
            assignTo: 'unknown-manager',
            dependsOn: [],
            priority: 'high',
            expectedOutput: 'result'
          }
        ]
      }
      const client = makeLLMClient(JSON.stringify(badPlan))
      const planner = new TaskPlanner(client, managers)

      await expect(planner.createPlan('do stuff', makeContext())).rejects.toThrow(
        /unknown manager.*unknown-manager/i
      )
    })

    it('accepts a plan where all assignTo values are known managers', async () => {
      const goodPlan: TaskPlan = {
        goal: 'valid',
        steps: [
          {
            id: 'step-1',
            description: 'code it',
            assignTo: 'coding',
            dependsOn: [],
            priority: 'high',
            expectedOutput: 'code'
          },
          {
            id: 'step-2',
            description: 'research it',
            assignTo: 'research',
            dependsOn: ['step-1'],
            priority: 'low',
            expectedOutput: 'report'
          }
        ]
      }
      const client = makeLLMClient(JSON.stringify(goodPlan))
      const planner = new TaskPlanner(client, managers)

      await expect(planner.createPlan('valid request', makeContext())).resolves.toEqual(goodPlan)
    })

    it('throws when plan has a missing steps array', async () => {
      const client = makeLLMClient(JSON.stringify({ goal: 'no steps' }))
      const planner = new TaskPlanner(client, managers)

      await expect(planner.createPlan('request', makeContext())).rejects.toThrow(
        /invalid plan/i
      )
    })
  })

  // ── replan ──────────────────────────────────

  describe('replan', () => {
    const completedResults: StepResult[] = [
      {
        stepId: 'step-1',
        status: 'completed',
        output: 'Research done',
        agentName: 'research',
        durationMs: 500,
        tokenUsage: { prompt: 100, completion: 50 }
      }
    ]

    const failedStep: TaskStep = {
      id: 'step-2',
      description: 'Implement feature',
      assignTo: 'coding',
      dependsOn: ['step-1'],
      priority: 'high',
      expectedOutput: 'Feature code'
    }

    const originalPlan: TaskPlan = {
      goal: 'Build feature',
      steps: [
        {
          id: 'step-1',
          description: 'Research',
          assignTo: 'research',
          dependsOn: [],
          priority: 'high',
          expectedOutput: 'Research doc'
        },
        failedStep
      ]
    }

    it('returns a new TaskPlan after failure', async () => {
      const newPlan: TaskPlan = {
        goal: 'Build feature (revised)',
        steps: [
          {
            id: 'step-3',
            description: 'Retry implementation with a simpler approach',
            assignTo: 'coding',
            dependsOn: [],
            priority: 'high',
            expectedOutput: 'Revised code'
          }
        ]
      }
      const client = makeLLMClient(JSON.stringify(newPlan))
      const planner = new TaskPlanner(client, managers)

      const result = await planner.replan(
        originalPlan,
        completedResults,
        failedStep,
        'Compilation error: missing dependency'
      )

      expect(result.goal).toBe('Build feature (revised)')
      expect(result.steps).toHaveLength(1)
    })

    it('passes failure info and completed steps into the LLM prompt', async () => {
      const newPlan: TaskPlan = {
        goal: 'revised',
        steps: [
          {
            id: 'step-3',
            description: 'retry',
            assignTo: 'coding',
            dependsOn: [],
            priority: 'medium',
            expectedOutput: 'done'
          }
        ]
      }
      const client = makeLLMClient(JSON.stringify(newPlan))
      const planner = new TaskPlanner(client, managers)

      await planner.replan(
        originalPlan,
        completedResults,
        failedStep,
        'timeout error'
      )

      expect(client.chat).toHaveBeenCalledOnce()
      const callArg = (client.chat as ReturnType<typeof vi.fn>).mock.calls[0][0]
      const userMsg = callArg.messages.find((m: any) => m.role === 'user')
      expect(userMsg?.content).toContain('timeout error')
      expect(userMsg?.content).toContain('step-2')
      expect(userMsg?.content).toContain('Build feature')
    })

    it('validates the replanned plan against known managers', async () => {
      const badPlan: TaskPlan = {
        goal: 'revised',
        steps: [
          {
            id: 'step-3',
            description: 'retry with wrong manager',
            assignTo: 'nonexistent-manager',
            dependsOn: [],
            priority: 'medium',
            expectedOutput: 'done'
          }
        ]
      }
      const client = makeLLMClient(JSON.stringify(badPlan))
      const planner = new TaskPlanner(client, managers)

      await expect(
        planner.replan(originalPlan, completedResults, failedStep, 'error')
      ).rejects.toThrow(/unknown manager.*nonexistent-manager/i)
    })

    it('handles markdown-wrapped JSON in replan response', async () => {
      const newPlan: TaskPlan = {
        goal: 'markdown replan',
        steps: [
          {
            id: 'step-3',
            description: 'retry',
            assignTo: 'research',
            dependsOn: [],
            priority: 'low',
            expectedOutput: 'output'
          }
        ]
      }
      const wrapped = '```json\n' + JSON.stringify(newPlan) + '\n```'
      const client = makeLLMClient(wrapped)
      const planner = new TaskPlanner(client, managers)

      const result = await planner.replan(
        originalPlan,
        completedResults,
        failedStep,
        'some error'
      )
      expect(result.goal).toBe('markdown replan')
    })
  })

  // ── extractJson edge cases (tested indirectly) ──

  describe('extractJson (indirect via createPlan)', () => {
    it('handles a response that is purely valid JSON with no surrounding text', async () => {
      const plan: TaskPlan = {
        goal: 'pure json',
        steps: [
          {
            id: 'step-1',
            description: 'step',
            assignTo: 'coding',
            dependsOn: [],
            priority: 'high',
            expectedOutput: 'out'
          }
        ]
      }
      const client = makeLLMClient(JSON.stringify(plan))
      const planner = new TaskPlanner(client, managers)

      const result = await planner.createPlan('pure json', makeContext())
      expect(result.goal).toBe('pure json')
    })
  })
})
