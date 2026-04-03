/**
 * AgentConfigAssistant - AI 驱动的 Agent 配置助手
 *
 * 通过对话式交互帮助用户配置 Agent，自动收集和生成配置信息。
 */

import type { LLMClient } from '../llm/types'
import type { createAgentRepo } from '../database/repositories/agentRepo'
import type { createSkillRepo } from '../database/repositories/skillRepo'
import { createChildLogger } from '../logger'

const log = createChildLogger('agent-config-assistant')

type AgentRepo = ReturnType<typeof createAgentRepo>
type SkillRepo = ReturnType<typeof createSkillRepo>

export interface ConfigSession {
  sessionId: string
  userId: string
  workspaceId: string
  conversationHistory: Array<{ role: 'user' | 'assistant'; content: string }>
  collectedConfig: Partial<AgentConfigData>
  currentStep: ConfigStep
  editingAgentId?: string // 如果是编辑模式
}

export interface AgentConfigData {
  name: string
  displayName: string
  avatar?: string
  description: string
  systemPrompt: string
  role: 'director' | 'manager' | 'worker'
  capabilities: string[]
  allowedTools: string[]
  execution: 'main' | 'worker'
  llmProvider?: string
  llmModel?: string
  llmBaseUrl?: string
  maxToolRounds: number
  timeoutMs: number
  isActive: boolean
  personality?: {
    tone?: string
    style?: string
    traits?: string[]
  }
  skillIds?: string[]
}

type ConfigStep =
  | 'initial'        // 初始阶段：询问是创建新 Agent 还是编辑现有
  | 'collecting'     // 收集信息阶段
  | 'confirming'     // 确认配置阶段
  | 'completed'      // 完成阶段

export class AgentConfigAssistant {
  private sessions = new Map<string, ConfigSession>()

  constructor(
    private llmClient: LLMClient,
    private agentRepo: AgentRepo,
    private skillRepo: SkillRepo
  ) {}

  /**
   * 创建新的配置会话
   */
  createSession(userId: string, workspaceId: string, editingAgentId?: string): ConfigSession {
    const sessionId = `config_${Date.now()}_${Math.random().toString(36).slice(2)}`

    const session: ConfigSession = {
      sessionId,
      userId,
      workspaceId,
      conversationHistory: [],
      collectedConfig: {},
      currentStep: 'initial',
      editingAgentId
    }

    this.sessions.set(sessionId, session)
    log.info({ sessionId, userId, editingAgentId }, 'Config session created')

    return session
  }

  /**
   * 获取会话
   */
  getSession(sessionId: string): ConfigSession | undefined {
    return this.sessions.get(sessionId)
  }

  /**
   * 处理用户消息并返回 AI 响应
   */
  async handleMessage(sessionId: string, userMessage: string): Promise<string> {
    const session = this.sessions.get(sessionId)
    if (!session) {
      throw new Error('Session not found')
    }

    // 添加用户消息到历史
    session.conversationHistory.push({ role: 'user', content: userMessage })

    // 根据当前阶段生成响应
    let response: string

    switch (session.currentStep) {
      case 'initial':
        response = await this.handleInitialStep(session, userMessage)
        break
      case 'collecting':
        response = await this.handleCollectingStep(session, userMessage)
        break
      case 'confirming':
        response = await this.handleConfirmingStep(session, userMessage)
        break
      case 'completed':
        response = '配置已完成！你可以开始使用这个 Agent 了。如需重新配置，请刷新页面。'
        break
      default:
        response = '抱歉，出现了未知错误。'
    }

    // 添加助手响应到历史
    session.conversationHistory.push({ role: 'assistant', content: response })

    return response
  }

  /**
   * 初始阶段：欢迎和了解用户需求
   */
  private async handleInitialStep(session: ConfigSession, userMessage: string): Promise<string> {
    // 如果是编辑模式，加载现有配置
    if (session.editingAgentId) {
      const agent = this.agentRepo.getById(session.editingAgentId)
      if (agent) {
        session.collectedConfig = this.agentRowToConfig(agent)
        session.currentStep = 'collecting'
        return `好的！我来帮你修改 "${agent.display_name || agent.name}" 的配置。\n\n你想修改哪些方面？比如：\n- 修改职责描述\n- 调整工具权限\n- 更改性格特征\n- 其他配置项\n\n请告诉我你的需求。`
      }
    }

    // 创建新 Agent 的情况
    const systemPrompt = this.buildSystemPrompt(session, 'initial')

    try {
      const llmResponse = await this.llmClient.chat({
        messages: [
          { role: 'system', content: systemPrompt },
          ...session.conversationHistory
        ],
        stream: false
      })

      const response = llmResponse.content

      // 尝试从 LLM 响应中提取信息
      await this.extractConfigFromMessage(session, userMessage, response)

      // 判断是否有足够信息进入收集阶段
      if (session.collectedConfig.role || session.collectedConfig.description) {
        session.currentStep = 'collecting'
      }

      return response
    } catch (err: any) {
      log.error({ err, sessionId: session.sessionId }, 'LLM call failed in initial step')
      return '抱歉，我遇到了一些问题。请稍后再试。'
    }
  }

  /**
   * 收集信息阶段：逐步收集配置信息
   */
  private async handleCollectingStep(session: ConfigSession, userMessage: string): Promise<string> {
    const systemPrompt = this.buildSystemPrompt(session, 'collecting')

    try {
      const llmResponse = await this.llmClient.chat({
        messages: [
          { role: 'system', content: systemPrompt },
          ...session.conversationHistory
        ],
        stream: false
      })

      const response = llmResponse.content

      // 从对话中提取配置信息
      await this.extractConfigFromMessage(session, userMessage, response)

      // 检查是否收集了足够的信息
      if (this.isConfigComplete(session.collectedConfig)) {
        session.currentStep = 'confirming'
        return response + '\n\n' + this.generateConfigSummary(session.collectedConfig)
      }

      return response
    } catch (err: any) {
      log.error({ err, sessionId: session.sessionId }, 'LLM call failed in collecting step')
      return '抱歉，我遇到了一些问题。请稍后再试。'
    }
  }

  /**
   * 确认阶段：展示配置并等待用户确认
   */
  private async handleConfirmingStep(session: ConfigSession, userMessage: string): Promise<string> {
    const lowerMsg = userMessage.toLowerCase().trim()

    // 检查确认关键词
    if (lowerMsg.includes('确认') || lowerMsg.includes('是的') || lowerMsg.includes('没问题') ||
        lowerMsg.includes('可以') || lowerMsg === '是' || lowerMsg === 'yes' || lowerMsg === 'ok') {
      // 保存配置
      try {
        await this.saveConfig(session)
        session.currentStep = 'completed'
        return '✅ 配置已保存成功！Agent 已创建并可以使用了。'
      } catch (err: any) {
        log.error({ err, sessionId: session.sessionId }, 'Failed to save config')
        return `保存配置时出错：${err.message}\n\n请重试或调整配置。`
      }
    }

    // 检查修改关键词
    if (lowerMsg.includes('修改') || lowerMsg.includes('改') || lowerMsg.includes('不') || lowerMsg.includes('调整')) {
      session.currentStep = 'collecting'
      return '好的，告诉我你想修改哪些地方？'
    }

    // 其他情况，重新展示配置摘要
    return '请确认以上配置是否正确？\n\n回复"确认"保存配置，或告诉我需要修改的地方。'
  }

  /**
   * 从对话中提取配置信息（使用 LLM 辅助）
   */
  private async extractConfigFromMessage(
    session: ConfigSession,
    userMessage: string,
    assistantResponse: string
  ): Promise<void> {
    const extractPrompt = `分析以下对话，提取 Agent 配置信息。以 JSON 格式返回提取到的字段。

用户消息：${userMessage}
助手回复：${assistantResponse}

当前已收集的配置：
${JSON.stringify(session.collectedConfig, null, 2)}

请返回 JSON 对象，只包含新提取或更新的字段。如果没有提取到任何信息，返回空对象 {}。

可提取的字段：
- name (string): Agent 唯一标识名
- displayName (string): 显示名称
- avatar (string): emoji 头像
- description (string): 职责描述
- role (string): director/manager/worker
- capabilities (string[]): 能力标签
- allowedTools (string[]): 工具权限，可选：run_command, file_operation, http_request, propose_skill_update
- personality.tone (string): 语调
- personality.style (string): 风格
- personality.traits (string[]): 性格特征

只返回 JSON，不要其他文字。`

    try {
      const llmResponse = await this.llmClient.chat({
        messages: [
          { role: 'system', content: '你是一个配置信息提取助手。' },
          { role: 'user', content: extractPrompt }
        ],
        stream: false
      })

      const extractResult = llmResponse.content

      // 确保 extractResult 是字符串
      const resultText = typeof extractResult === 'string' ? extractResult : JSON.stringify(extractResult)

      // 尝试解析 JSON
      const jsonMatch = resultText.match(/\{[\s\S]*\}/)
      if (jsonMatch) {
        const extracted = JSON.parse(jsonMatch[0])

        // 合并到已收集的配置
        Object.assign(session.collectedConfig, extracted)

        // 处理嵌套的 personality
        if (extracted.personality) {
          session.collectedConfig.personality = {
            ...session.collectedConfig.personality,
            ...extracted.personality
          }
        }

        log.info({ sessionId: session.sessionId, extracted }, 'Extracted config from message')
      }
    } catch (err: any) {
      log.warn({ err, sessionId: session.sessionId }, 'Failed to extract config, continuing anyway')
    }
  }

  /**
   * 构建系统提示词
   */
  private buildSystemPrompt(session: ConfigSession, step: ConfigStep): string {
    const basePrompt = `你是一个专业的 AI Agent 配置助手。你的任务是通过友好的对话，帮助用户配置一个 AI Agent。

Agent 可以是以下角色之一：
- **director**（总监）：负责整体战略规划和团队协调
- **manager**（经理）：负责特定领域的任务管理和协调
- **worker**（员工）：负责执行具体任务

可用的工具：
- run_command: 执行命令行操作
- file_operation: 文件读写操作
- http_request: HTTP 请求
- propose_skill_update: 提议技能更新

当前已收集的配置：
${JSON.stringify(session.collectedConfig, null, 2)}
`

    if (step === 'initial') {
      return basePrompt + `
你现在处于初始阶段。请：
1. 友好地欢迎用户
2. 询问他们想要创建什么样的 Agent
3. 了解 Agent 的主要职责和用途
4. 保持对话自然流畅，不要一次问太多问题

记住：用中文交流，语气友好专业。`
    }

    if (step === 'collecting') {
      const missing = this.getMissingFields(session.collectedConfig)
      return basePrompt + `
你现在处于信息收集阶段。

还需要收集的信息：${missing.join(', ')}

请：
1. 根据用户的回复，识别并记录配置信息
2. 如有缺失的关键信息，用自然的方式询问
3. 根据用户描述，主动推荐合适的配置（如角色、工具等）
4. 一次最多询问 1-2 个问题，保持对话流畅

如果信息已经足够完整（至少有 name, role, description, systemPrompt），告诉用户"配置信息收集完毕，让我为你总结一下"。

记住：用中文交流，语气友好专业。`
    }

    return basePrompt
  }

  /**
   * 检查配置是否完整
   */
  private isConfigComplete(config: Partial<AgentConfigData>): boolean {
    return !!(
      config.name &&
      config.role &&
      config.description &&
      config.systemPrompt
    )
  }

  /**
   * 获取缺失的字段
   */
  private getMissingFields(config: Partial<AgentConfigData>): string[] {
    const missing: string[] = []
    if (!config.name) missing.push('唯一标识名')
    if (!config.displayName) missing.push('显示名称')
    if (!config.role) missing.push('角色')
    if (!config.description) missing.push('职责描述')
    if (!config.systemPrompt) missing.push('系统提示词')
    return missing
  }

  /**
   * 生成配置摘要
   */
  private generateConfigSummary(config: Partial<AgentConfigData>): string {
    return `
📋 **配置摘要**

**基本信息**
- 名称：${config.name || '未设置'}
- 显示名称：${config.displayName || config.name || '未设置'}
- 头像：${config.avatar || '🤖'}
- 角色：${config.role || '未设置'}

**职责描述**
${config.description || '未设置'}

**System Prompt**
${config.systemPrompt || '未设置'}

${config.capabilities?.length ? `**能力标签**\n${config.capabilities.join(', ')}` : ''}

${config.allowedTools?.length ? `**工具权限**\n${config.allowedTools.join(', ')}` : ''}

${config.personality ? `**性格特征**
- 语调：${config.personality.tone || '未设置'}
- 风格：${config.personality.style || '未设置'}
${config.personality.traits?.length ? `- 特征：${config.personality.traits.join(', ')}` : ''}` : ''}

---
请确认以上配置是否正确？回复"确认"保存，或告诉我需要修改的地方。
`
  }

  /**
   * 保存配置到数据库
   */
  private async saveConfig(session: ConfigSession): Promise<void> {
    const config = session.collectedConfig as AgentConfigData

    // 填充默认值
    const agentData = {
      name: config.name,
      displayName: config.displayName || config.name,
      avatar: config.avatar || '🤖',
      description: config.description,
      systemPrompt: config.systemPrompt,
      role: config.role,
      capabilities: JSON.stringify(config.capabilities || []),
      allowedTools: JSON.stringify(config.allowedTools || []),
      execution: config.execution || 'main',
      llmProvider: config.llmProvider || null,
      llmModel: config.llmModel || null,
      llmBaseUrl: config.llmBaseUrl || null,
      maxToolRounds: config.maxToolRounds || 20,
      timeoutMs: config.timeoutMs || 300000,
      isActive: config.isActive !== false ? 1 : 0,
      personalityJson: config.personality ? JSON.stringify(config.personality) : null,
      workspaceId: session.workspaceId
    }

    if (session.editingAgentId) {
      // 更新模式
      this.agentRepo.update(session.editingAgentId, agentData)
      log.info({ agentId: session.editingAgentId }, 'Agent config updated')
    } else {
      // 创建模式
      const created = this.agentRepo.create(agentData)
      log.info({ agentId: created.id, name: created.name }, 'Agent created')
    }
  }

  /**
   * 将数据库行转换为配置对象
   */
  private agentRowToConfig(agent: any): Partial<AgentConfigData> {
    let capabilities: string[] = []
    let allowedTools: string[] = []
    let personality: any = undefined

    try { capabilities = JSON.parse(agent.capabilities || '[]') } catch { /* ignore */ }
    try { allowedTools = JSON.parse(agent.allowed_tools || '[]') } catch { /* ignore */ }
    try { personality = JSON.parse(agent.personality_json || 'null') } catch { /* ignore */ }

    return {
      name: agent.name,
      displayName: agent.display_name,
      avatar: agent.avatar,
      description: agent.description,
      systemPrompt: agent.system_prompt,
      role: agent.role,
      capabilities,
      allowedTools,
      execution: agent.execution,
      llmProvider: agent.llm_provider,
      llmModel: agent.llm_model,
      llmBaseUrl: agent.llm_base_url,
      maxToolRounds: agent.max_tool_rounds,
      timeoutMs: agent.timeout_ms,
      isActive: agent.is_active === 1,
      personality
    }
  }

  /**
   * 删除会话
   */
  deleteSession(sessionId: string): void {
    this.sessions.delete(sessionId)
    log.info({ sessionId }, 'Config session deleted')
  }

  /**
   * 清理过期会话（超过 1 小时）
   */
  cleanupSessions(): void {
    const now = Date.now()
    for (const [sessionId, session] of this.sessions.entries()) {
      const sessionTime = parseInt(sessionId.split('_')[1])
      if (now - sessionTime > 3600000) { // 1 hour
        this.sessions.delete(sessionId)
        log.info({ sessionId }, 'Expired session cleaned up')
      }
    }
  }
}
