import { describe, it, expect, vi } from 'vitest'
import { BaseAgent } from '../../../src/main/agent/BaseAgent'
import { AgentBus } from '../../../src/main/agent/AgentBus'
import type { AgentTask, AgentTaskResult, AgentContext } from '../../../src/main/agent/types'
import type { Skill } from '../../../src/main/skill/SkillTypes'

// Helper to create a minimal Skill object
function makeSkill(name: string, content: string, overrides: Partial<Skill> = {}): Skill {
  return {
    name,
    description: `${name} description`,
    version: '1.0.0',
    allowedTools: [],
    allowedAgents: [],
    tags: [],
    content,
    skillDir: '/skills/' + name,
    skillFile: '/skills/' + name + '/SKILL.md',
    category: 'builtin',
    enabled: true,
    ...overrides
  }
}

// Subclass that exposes protected methods for testing
class TestableAgent extends BaseAgent {
  constructor(bus: AgentBus, systemPrompt = 'Base system prompt') {
    super({
      name: 'test-agent',
      description: 'Test agent',
      systemPrompt,
      capabilities: ['test'],
      execution: 'main'
    }, bus)
  }

  public exposedGetEnhancedSystemPrompt(): string {
    return this.getEnhancedSystemPrompt()
  }

  public exposedBuildMessages(task: AgentTask, context: AgentContext) {
    return this.buildMessages(task, context)
  }

  protected async run(task: AgentTask, context: AgentContext): Promise<AgentTaskResult> {
    const messages = this.buildMessages(task, context)
    const response = await context.llmClient.chat({ messages })
    return {
      taskId: task.id,
      agentName: this.config.name,
      status: 'completed',
      output: response.content,
      summary: 'done',
      usage: response.usage,
      durationMs: 0
    }
  }
}

const mockLLMClient = {
  provider: 'test' as const,
  chat: vi.fn().mockResolvedValue({
    content: 'response',
    model: 'test',
    usage: { promptTokens: 10, completionTokens: 5 },
    finishReason: 'stop'
  }),
  chatStream: vi.fn()
}

const baseTask: AgentTask = {
  id: 't1',
  type: 'test',
  description: 'test task',
  input: {},
  priority: 5
}

const baseContext: AgentContext = {
  userId: 'u1',
  conversationId: 'c1',
  llmClient: mockLLMClient,
  memories: []
}

describe('BaseAgent - Skills 注入', () => {
  it('getEnhancedSystemPrompt 在没有 skills 时返回原始 systemPrompt', () => {
    const bus = new AgentBus()
    const agent = new TestableAgent(bus)

    const result = agent.exposedGetEnhancedSystemPrompt()

    expect(result).toBe('Base system prompt')
    bus.dispose()
  })

  it('setSkills 存储 skills', () => {
    const bus = new AgentBus()
    const agent = new TestableAgent(bus)
    const skills = [makeSkill('skill-a', '# Skill A content')]

    agent.setSkills(skills)

    // Verify skills are stored by checking enhanced prompt includes them
    const prompt = agent.exposedGetEnhancedSystemPrompt()
    expect(prompt).toContain('skill-a')
    bus.dispose()
  })

  it('getEnhancedSystemPrompt 在有 skills 时追加 skills 内容', () => {
    const bus = new AgentBus()
    const agent = new TestableAgent(bus)
    agent.setSkills([
      makeSkill('python-expert', 'You are an expert in Python.'),
      makeSkill('code-review', 'Always review code for security issues.')
    ])

    const result = agent.exposedGetEnhancedSystemPrompt()

    expect(result).toContain('Base system prompt')
    expect(result).toContain('--- 以下是你的专业技能 ---')
    expect(result).toContain('## python-expert')
    expect(result).toContain('You are an expert in Python.')
    expect(result).toContain('## code-review')
    expect(result).toContain('Always review code for security issues.')
    bus.dispose()
  })

  it('skills section 遵守字符预算 (~6000 chars)', () => {
    const bus = new AgentBus()
    const agent = new TestableAgent(bus)

    // Each skill content is ~1500 chars; 5 skills = ~7500 chars total, should exceed budget
    const largeContent = 'x'.repeat(1500)
    const skills = Array.from({ length: 5 }, (_, i) =>
      makeSkill(`skill-${i}`, largeContent)
    )
    agent.setSkills(skills)

    const result = agent.exposedGetEnhancedSystemPrompt()

    // Budget is 6000 chars for the skills section
    // Each entry is "## skill-N\n" + 1500 "x" chars + "\n\n" = ~1515 chars
    // 4 entries = ~6060 chars so 5th should be cut off
    expect(result).toContain('## skill-0')
    expect(result).toContain('## skill-1')
    expect(result).toContain('## skill-2')
    // The 5th skill (index 4) should not fit
    expect(result).not.toContain('## skill-4')
    bus.dispose()
  })

  it('skills content 不超过 6000 字符预算时全部包含', () => {
    const bus = new AgentBus()
    const agent = new TestableAgent(bus)

    const skills = [
      makeSkill('skill-a', 'Short content A.'),
      makeSkill('skill-b', 'Short content B.')
    ]
    agent.setSkills(skills)

    const result = agent.exposedGetEnhancedSystemPrompt()

    expect(result).toContain('## skill-a')
    expect(result).toContain('Short content A.')
    expect(result).toContain('## skill-b')
    expect(result).toContain('Short content B.')
    bus.dispose()
  })

  it('buildMessages 使用增强后的 system prompt', () => {
    const bus = new AgentBus()
    const agent = new TestableAgent(bus)
    agent.setSkills([makeSkill('my-skill', 'Skill instructions here.')])

    const messages = agent.exposedBuildMessages(baseTask, baseContext)

    expect(messages[0].role).toBe('system')
    expect(messages[0].content).toContain('Base system prompt')
    expect(messages[0].content).toContain('--- 以下是你的专业技能 ---')
    expect(messages[0].content).toContain('## my-skill')
    expect(messages[0].content).toContain('Skill instructions here.')
    bus.dispose()
  })

  it('buildMessages 在没有 skills 时仍然正常工作', () => {
    const bus = new AgentBus()
    const agent = new TestableAgent(bus)

    const messages = agent.exposedBuildMessages(baseTask, baseContext)

    expect(messages[0].role).toBe('system')
    expect(messages[0].content).toBe('Base system prompt')
    expect(messages[0].content).not.toContain('专业技能')
    bus.dispose()
  })

  it('空 skills 数组时不添加 skills section', () => {
    const bus = new AgentBus()
    const agent = new TestableAgent(bus)
    agent.setSkills([])

    const result = agent.exposedGetEnhancedSystemPrompt()

    expect(result).toBe('Base system prompt')
    expect(result).not.toContain('专业技能')
    bus.dispose()
  })
})
