import Anthropic from "@anthropic-ai/sdk"
import { join } from "node:path"
import type { LLMTierSettings } from "../agentRunner.js"
import type { ReflectionContext, ReflectionResult, ReflectionTriggerState } from "./types.js"
import type { ReflectionConfig } from "./config.js"
import { DEFAULT_REFLECTION_CONFIG } from "./config.js"
import { MemoryStore } from "../../memory/store.js"
import { createSkill, listSkills } from "../../skills/loader.js"
import { getMemoryDir } from "../../storage/paths.js"
import { MEMORY_REFLECTION_PROMPT, SKILL_EXTRACTION_PROMPT } from "./prompts.js"

// ---------------------------------------------------------------------------
// ReflectionService
// ---------------------------------------------------------------------------

/**
 * 反思服务：Agent 执行后自动进行 Memory 反思和 Skill 提取。
 * 异步执行，不阻塞主对话流程。使用 cheap 模型节约成本。
 */
export class ReflectionService {
  private config: ReflectionConfig
  private llmSettings: LLMTierSettings | null
  private anthropic: Anthropic | null = null

  /** Per-agent trigger state (in-memory, session-scoped) */
  private agentStates = new Map<string, ReflectionTriggerState>()

  constructor(llmSettings: LLMTierSettings | null, config: Partial<ReflectionConfig> = {}) {
    this.llmSettings = llmSettings
    this.config = { ...DEFAULT_REFLECTION_CONFIG, ...config }

    if (llmSettings?.apiKey) {
      this.anthropic = new Anthropic({
        apiKey: llmSettings.apiKey,
        baseURL: llmSettings.baseUrl,
      })
    }
  }

  // -------------------------------------------------------------------------
  // Public API
  // -------------------------------------------------------------------------

  /**
   * 触发反思（异步执行，不阻塞调用方）
   * 在 executeAgentCore 完成后调用
   */
  trigger(ctx: ReflectionContext): void {
    if (!this.config.enabled || !this.anthropic) return

    // 异步执行，不等待结果
    this.runReflection(ctx).catch((err) => {
      console.error(`[reflection] Error for ${ctx.agentName}:`, err)
    })
  }

  /**
   * 获取 Agent 的当前触发状态（用于调试/测试）
   */
  getState(agentName: string): ReflectionTriggerState | undefined {
    return this.agentStates.get(agentName)
  }

  /**
   * 重置 Agent 的触发状态（用于测试）
   */
  resetState(agentName: string): void {
    this.agentStates.delete(agentName)
  }

  // -------------------------------------------------------------------------
  // Private: Main Reflection Logic
  // -------------------------------------------------------------------------

  private async runReflection(ctx: ReflectionContext): Promise<ReflectionResult> {
    const state = this.getOrCreateState(ctx.agentName)
    const result: ReflectionResult = {
      memoryReflected: false,
      skillExtracted: false,
    }

    // 更新计数
    state.turnCount++

    // 判断是否触发 Memory 反思
    if (this.shouldReflectMemory(state)) {
      try {
        const entry = await this.reflectMemory(ctx)
        if (entry) {
          result.memoryReflected = true
          result.memoryEntry = entry
          state.lastMemoryReflectionAt = new Date().toISOString()
        }
      } catch (err) {
        result.error = `Memory reflection failed: ${err}`
        console.error(`[reflection] Memory reflection failed for ${ctx.agentName}:`, err)
      }
    }

    // 判断是否触发 Skill 提取
    if (this.shouldExtractSkill(ctx, state)) {
      try {
        const skillName = await this.extractSkill(ctx)
        if (skillName) {
          result.skillExtracted = true
          result.skillName = skillName
          state.lastSkillExtractionAt = new Date().toISOString()
        }
      } catch (err) {
        const errMsg = `Skill extraction failed: ${err}`
        result.error = result.error ? `${result.error}; ${errMsg}` : errMsg
        console.error(`[reflection] Skill extraction failed for ${ctx.agentName}:`, err)
      }
    }

    return result
  }

  // -------------------------------------------------------------------------
  // Private: Trigger Conditions
  // -------------------------------------------------------------------------

  private getOrCreateState(agentName: string): ReflectionTriggerState {
    let state = this.agentStates.get(agentName)
    if (!state) {
      state = { turnCount: 0, toolCallCount: 0 }
      this.agentStates.set(agentName, state)
    }
    return state
  }

  private shouldReflectMemory(state: ReflectionTriggerState): boolean {
    const { turnInterval, minIntervalSeconds } = this.config.memory

    // 交互次数未达阈值
    if (state.turnCount < turnInterval || state.turnCount % turnInterval !== 0) {
      return false
    }

    // 时间间隔检查
    if (state.lastMemoryReflectionAt) {
      const elapsed = (Date.now() - new Date(state.lastMemoryReflectionAt).getTime()) / 1000
      if (elapsed < minIntervalSeconds) return false
    }

    return true
  }

  private shouldExtractSkill(ctx: ReflectionContext, state: ReflectionTriggerState): boolean {
    const { toolCallInterval, minIntervalSeconds, taskModeOnly } = this.config.skill

    // 仅任务模式
    if (taskModeOnly && !ctx.isTask) return false

    // 基于 turnCount 触发（因为 SDK 目前不返回 toolCallCount）
    // 使用 turnCount 作为代理指标：任务模式下每 N 轮触发一次
    if (state.turnCount < toolCallInterval || state.turnCount % toolCallInterval !== 0) {
      return false
    }

    // 时间间隔检查
    if (state.lastSkillExtractionAt) {
      const elapsed = (Date.now() - new Date(state.lastSkillExtractionAt).getTime()) / 1000
      if (elapsed < minIntervalSeconds) return false
    }

    return true
  }

  // -------------------------------------------------------------------------
  // Private: Memory Reflection
  // -------------------------------------------------------------------------

  private async reflectMemory(ctx: ReflectionContext): Promise<string | null> {
    if (!this.anthropic) return null

    const prompt = this.buildMemoryReflectionPrompt(ctx)

    console.log(`[reflection] Running memory reflection for ${ctx.agentName}`)

    const response = await this.anthropic.messages.create({
      model: this.llmSettings!.model,
      max_tokens: 500,
      messages: [{ role: "user", content: prompt }],
    })

    const content = response.content[0]
    if (content.type !== "text") return null

    const entry = this.parseMemoryEntry(content.text)
    if (!entry) {
      console.log(`[reflection] No actionable memory entry from reflection`)
      return null
    }

    // 写入 MemoryStore
    const globalUserPath = join(getMemoryDir(), "USER.md")
    const memoryStore = new MemoryStore(ctx.memoryDir, { globalUserPath })
    await memoryStore.load()

    const result = await memoryStore.add("memory", entry)
    if (result.success) {
      console.log(
        `[reflection] Added memory entry for ${ctx.agentName}: ${entry.slice(0, 50)}...`,
      )
      return entry
    }
    console.log(`[reflection] Failed to add memory: ${result.error}`)
    return null
  }

  private buildMemoryReflectionPrompt(ctx: ReflectionContext): string {
    const messagesText = ctx.messages
      .slice(-10) // 最近 10 条消息
      .map((m) => `[${m.author.displayName ?? m.author.name}]: ${m.content}`)
      .join("\n\n")

    return MEMORY_REFLECTION_PROMPT.replace(
      "{{AGENT_NAME}}",
      ctx.agentConfig.displayName ?? ctx.agentConfig.name,
    )
      .replace("{{AGENT_DESCRIPTION}}", ctx.agentConfig.description)
      .replace("{{MESSAGES}}", messagesText)
      .replace("{{RESPONSE}}", ctx.responseText.slice(0, 1000))
  }

  private parseMemoryEntry(text: string): string | null {
    // 解析格式：<memory>...</memory>
    const match = text.match(/<memory>([\s\S]*?)<\/memory>/)
    if (match) return match[1].trim()

    // 如果响应包含 NO_MEMORY 标记，返回 null
    if (text.includes("NO_MEMORY") || text.includes("无需记录")) return null

    // 如果是简短的直接内容，也可接受（fallback）
    const trimmed = text.trim()
    if (trimmed.length < 300 && trimmed.length > 10 && !trimmed.includes("<")) {
      return trimmed
    }

    return null
  }

  // -------------------------------------------------------------------------
  // Private: Skill Extraction
  // -------------------------------------------------------------------------

  private async extractSkill(ctx: ReflectionContext): Promise<string | null> {
    if (!this.anthropic) return null

    const prompt = await this.buildSkillExtractionPrompt(ctx)

    console.log(`[reflection] Running skill extraction for ${ctx.agentName}`)

    const response = await this.anthropic.messages.create({
      model: this.llmSettings!.model,
      max_tokens: 1500,
      messages: [{ role: "user", content: prompt }],
    })

    const content = response.content[0]
    if (content.type !== "text") return null

    const skillData = this.parseSkillContent(content.text)
    if (!skillData) {
      console.log(`[reflection] No skill worth extracting`)
      return null
    }

    // 检查 Skill 是否已存在
    const existingSkills = await listSkills()
    if (existingSkills.some((s) => s.name === skillData.name)) {
      console.log(`[reflection] Skill "${skillData.name}" already exists, skipping`)
      return null
    }

    // 创建 Skill
    const result = await createSkill(skillData.name, skillData.content, "auto-extracted")
    if (result.success) {
      console.log(`[reflection] Created skill: ${skillData.name}`)
      return skillData.name
    }
    console.log(`[reflection] Failed to create skill: ${result.error}`)
    return null
  }

  private async buildSkillExtractionPrompt(ctx: ReflectionContext): Promise<string> {
    // 获取现有 skills 列表
    const existingSkills = await listSkills()
    const skillsList =
      existingSkills.map((s) => `- ${s.name}: ${s.description}`).join("\n") || "(暂无)"

    return SKILL_EXTRACTION_PROMPT.replace(
      "{{AGENT_NAME}}",
      ctx.agentConfig.displayName ?? ctx.agentConfig.name,
    )
      .replace("{{EXISTING_SKILLS}}", skillsList)
      .replace("{{RESPONSE}}", ctx.responseText.slice(0, 2000))
      .replace("{{PROJECT_DIR}}", ctx.projectDir ?? "(未绑定)")
  }

  private parseSkillContent(text: string): { name: string; content: string } | null {
    // 解析格式：<skill name="xxx">...</skill>
    const match = text.match(/<skill\s+name="([^"]+)">([\s\S]*?)<\/skill>/)
    if (!match) {
      // 检查是否明确表示不需要提取
      if (text.includes("NO_SKILL") || text.includes("无需提取")) return null
      return null
    }

    const name = match[1]
      .trim()
      .toLowerCase()
      .replace(/\s+/g, "-")
    const content = match[2].trim()

    // 验证 name 格式
    if (!/^[a-z][a-z0-9-]*$/.test(name)) return null

    // 确保 content 包含 frontmatter
    if (!content.startsWith("---")) return null

    return { name, content }
  }
}
