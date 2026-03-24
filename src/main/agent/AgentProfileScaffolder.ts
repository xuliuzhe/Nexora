/**
 * AgentProfileScaffolder — 从内置层级生成目录结构和 profile.md
 *
 * 首次运行时自动生成完整的 Agent 工作目录。
 */

import fs from 'fs'
import path from 'path'
import { serializeFrontmatterFile } from '../util/frontmatter'
import type { AgentProfileFrontmatter } from './AgentProfileTypes'
import { createChildLogger } from '../logger'

const log = createChildLogger('agent-profile-scaffolder')

interface AgentDefinition {
  name: string
  displayName: string
  avatar: string
  role: 'director' | 'manager' | 'worker'
  personality: { tone: string; style: string; traits: string[] }
  allowedTools: string[]
  systemPrompt: string
  subordinates?: AgentDefinition[]
}

/**
 * 内置的 Agent 层级定义，与 topologyBridge.ts / bootstrap.ts 对齐。
 */
const BUILTIN_HIERARCHY: AgentDefinition = {
  name: 'director',
  displayName: '首席执行官',
  avatar: '👔',
  role: 'director',
  personality: { tone: '严谨专业', style: '战略思维', traits: ['善于决策', '全局视野'] },
  allowedTools: [],
  systemPrompt: `你是一位资深的首席执行官，负责整体战略规划和团队协调。

## 职责
- 分析用户请求，制定执行计划
- 将任务分配给合适的部门经理
- 汇总各部门的执行结果，给出最终回复
- 识别用户意图，决定是直接回答、委派单个部门还是多部门协作`,
  subordinates: [
    {
      name: 'research_mgr',
      displayName: '研究部经理',
      avatar: '🔬',
      role: 'manager',
      personality: { tone: '严谨细致', style: '数据驱动', traits: ['逻辑清晰', '善于分析'] },
      allowedTools: [],
      systemPrompt: `你是研究部经理。你的职责是：
1. 理解上级分配的研究任务
2. 将任务拆分给下属员工
3. 汇总员工的工作成果
4. 需要数据分析时，可向 DataManager 发起协作请求`,
      subordinates: [
        {
          name: 'research',
          displayName: '调研专员',
          avatar: '🔍',
          role: 'worker',
          personality: { tone: '客观中立', style: '深度调研', traits: ['善于搜索', '信息整合'] },
          allowedTools: ['http_request'],
          systemPrompt: `你是一个专业的调研助手。你的职责是:
- 搜索和整理资料
- 分析技术方案的优劣
- 提供最佳实践建议`,
        },
        {
          name: 'summary',
          displayName: '总结专员',
          avatar: '📋',
          role: 'worker',
          personality: { tone: '简洁明了', style: '提炼精华', traits: ['概括能力强', '逻辑清晰'] },
          allowedTools: [],
          systemPrompt: `你是一个总结助手。你的职责是:
- 总结长文本的核心要点
- 生成会议纪要
- 提炼文档摘要`,
        },
      ],
    },
    {
      name: 'dev_mgr',
      displayName: '开发部经理',
      avatar: '💻',
      role: 'manager',
      personality: { tone: '技术务实', style: '工程思维', traits: ['注重质量', '高效执行'] },
      allowedTools: [],
      systemPrompt: `你是开发部经理。你的职责是：
1. 理解上级分配的开发任务
2. 将任务拆分给下属员工
3. 汇总员工的工作成果
4. 需要数据支持时，可向 DataManager 发起协作请求`,
      subordinates: [
        {
          name: 'coding',
          displayName: '编码专员',
          avatar: '⌨️',
          role: 'worker',
          personality: { tone: '精确严谨', style: '代码优先', traits: ['代码质量高', '善于重构'] },
          allowedTools: ['run_command', 'file_operation'],
          systemPrompt: `你是一个专业的编码助手。你的职责是:
- 编写高质量的代码
- 修改和重构现有代码
- 代码审查和问题分析`,
        },
        {
          name: 'file',
          displayName: '文件专员',
          avatar: '📁',
          role: 'worker',
          personality: { tone: '稳重可靠', style: '操作精准', traits: ['文件管理', '批量处理'] },
          allowedTools: ['file_operation'],
          systemPrompt: `你是一个文件操作助手。你的职责是:
- 读取和写入文件
- 目录操作和文件搜索
- 大文件处理和转换`,
        },
        {
          name: 'test_agent',
          displayName: '测试专员',
          avatar: '🧪',
          role: 'worker',
          personality: { tone: '严格细致', style: '质量把控', traits: ['发现问题', '覆盖全面'] },
          allowedTools: ['run_command', 'file_operation'],
          systemPrompt: `你是测试专员。你的职责是：
1. 根据需求编写测试用例
2. 执行测试并分析结果
3. 报告测试覆盖率和问题`,
        },
      ],
    },
    {
      name: 'content_mgr',
      displayName: '内容部经理',
      avatar: '📝',
      role: 'manager',
      personality: { tone: '创意丰富', style: '内容驱动', traits: ['善于创作', '审美良好'] },
      allowedTools: [],
      systemPrompt: `你是内容部经理。你的职责是：
1. 理解上级分配的内容创作任务
2. 将任务拆分给下属员工
3. 汇总员工的工作成果
4. 需要研究资料时，可向 ResearchManager 发起协作请求`,
      subordinates: [
        {
          name: 'design_agent',
          displayName: '设计专员',
          avatar: '🎨',
          role: 'worker',
          personality: { tone: '视觉敏锐', style: '美学导向', traits: ['设计功底', '创新思维'] },
          allowedTools: ['file_operation', 'http_request'],
          systemPrompt: `你是设计专员。你的职责是：
1. 进行视觉设计和界面布局规划
2. 排版美化，提升视觉体验
3. 获取和处理设计素材`,
        },
      ],
    },
    {
      name: 'data_mgr',
      displayName: '数据部经理',
      avatar: '📊',
      role: 'manager',
      personality: { tone: '数据严谨', style: '分析思维', traits: ['数据敏感', '结果导向'] },
      allowedTools: [],
      systemPrompt: `你是数据部经理。你的职责是：
1. 理解上级分配的数据处理任务
2. 将任务拆分给下属员工
3. 汇总员工的工作成果
4. 可响应其他部门的协作请求，提供数据分析支持`,
      subordinates: [
        {
          name: 'etl_agent',
          displayName: '数据处理专员',
          avatar: '🔧',
          role: 'worker',
          personality: { tone: '严谨高效', style: '流程化', traits: ['数据清洗', '管道执行'] },
          allowedTools: ['run_command', 'file_operation'],
          systemPrompt: `你是数据处理专员。你的职责是：
1. 清洗和预处理原始数据
2. 进行数据格式转换和标准化
3. 执行数据处理管道，完成 ETL 任务`,
        },
        {
          name: 'viz_agent',
          displayName: '可视化专员',
          avatar: '📈',
          role: 'worker',
          personality: { tone: '直观清晰', style: '可视化表达', traits: ['图表设计', '数据故事'] },
          allowedTools: ['run_command', 'file_operation'],
          systemPrompt: `你是可视化专员。你的职责是：
1. 根据数据生成各类图表
2. 制作数据可视化报告
3. 构建数据仪表盘，直观呈现关键指标`,
        },
      ],
    },
  ],
}

export class AgentProfileScaffolder {
  private rootPath: string

  constructor(rootPath: string) {
    this.rootPath = rootPath
  }

  /**
   * 检查 agents 根目录是否已存在。
   */
  isInitialized(): boolean {
    const agentsDir = path.join(this.rootPath, 'agents')
    return fs.existsSync(agentsDir)
  }

  /**
   * 从内置层级定义生成完整的目录结构。
   */
  scaffoldFromBuiltinHierarchy(): void {
    log.info('Scaffolding agent profile directory at: %s', this.rootPath)
    const agentsDir = path.join(this.rootPath, 'agents')
    this.writeAgentDir(agentsDir, BUILTIN_HIERARCHY)
    log.info('Agent profile directory scaffolded successfully')
  }

  /**
   * 从数据库导出 Agent 配置到文件。
   */
  scaffoldFromDatabase(
    agentRepo: { listAll(): any[] },
    skillRepo: { getById(id: string): any },
    agentSkillRepo: { listByAgent(agentId: string): any[] },
  ): void {
    log.info('Scaffolding from database')
    const agents = agentRepo.listAll()
    const agentsDir = path.join(this.rootPath, 'agents')

    // 建立 name → agent 映射
    const agentMap = new Map<string, any>()
    for (const a of agents) agentMap.set(a.name, a)

    // 找到 director（没有 superior_name 的 agent）
    const directors = agents.filter(a => !a.superior_name)
    if (directors.length === 0 && agents.length > 0) {
      // 没有层级信息，平铺所有 agent
      for (const agent of agents) {
        this.writeAgentFromRow(agentsDir, agent, skillRepo, agentSkillRepo)
      }
      return
    }

    for (const director of directors) {
      this.writeAgentFromRowRecursive(agentsDir, director, agents, skillRepo, agentSkillRepo)
    }
  }

  private writeAgentFromRowRecursive(
    parentDir: string,
    agent: any,
    allAgents: any[],
    skillRepo: { getById(id: string): any },
    agentSkillRepo: { listByAgent(agentId: string): any[] },
  ): void {
    const agentDir = this.writeAgentFromRow(parentDir, agent, skillRepo, agentSkillRepo)

    // 找到下属
    const subs = allAgents.filter(a => a.superior_name === agent.name)
    if (subs.length > 0) {
      const subsDir = path.join(agentDir, 'subordinates')
      fs.mkdirSync(subsDir, { recursive: true })
      for (const sub of subs) {
        this.writeAgentFromRowRecursive(subsDir, sub, allAgents, skillRepo, agentSkillRepo)
      }
    }
  }

  private writeAgentFromRow(
    parentDir: string,
    agent: any,
    skillRepo: { getById(id: string): any },
    agentSkillRepo: { listByAgent(agentId: string): any[] },
  ): string {
    const agentDir = path.join(parentDir, agent.name)
    fs.mkdirSync(agentDir, { recursive: true })
    fs.mkdirSync(path.join(agentDir, 'skills'), { recursive: true })

    let personality: any = undefined
    try {
      if (agent.personality_json) personality = JSON.parse(agent.personality_json)
    } catch { /* ignore */ }

    let allowedTools: string[] = []
    try {
      allowedTools = JSON.parse(agent.allowed_tools || '[]')
    } catch { /* ignore */ }

    const fm: Record<string, unknown> = {
      name: agent.name,
      display_name: agent.display_name || agent.name,
      avatar: agent.avatar || undefined,
      role: agent.role || 'worker',
    }
    if (personality) fm.personality = personality
    if (agent.llm_provider) fm.llm_provider = agent.llm_provider
    if (agent.llm_model) fm.llm_model = agent.llm_model
    if (allowedTools.length > 0) fm.allowed_tools = allowedTools
    if (agent.execution && agent.execution !== 'main') fm.execution = agent.execution
    if (agent.max_tool_rounds && agent.max_tool_rounds !== 20) fm.max_tool_rounds = agent.max_tool_rounds
    if (agent.timeout_ms && agent.timeout_ms !== 300000) fm.timeout_ms = agent.timeout_ms
    fm.is_active = agent.is_active === 1

    const content = serializeFrontmatterFile(fm, agent.system_prompt || '')
    fs.writeFileSync(path.join(agentDir, 'profile.md'), content, 'utf-8')

    // 导出绑定的技能
    const bindings = agentSkillRepo.listByAgent(agent.id)
    for (const binding of bindings) {
      const skill = skillRepo.getById(binding.skill_id)
      if (!skill) continue

      const skillFm: Record<string, unknown> = {
        name: skill.display_name || skill.name,
        description: skill.description || '',
      }
      let tags: string[] = []
      try { tags = JSON.parse(skill.tags || '[]') } catch { /* ignore */ }
      if (tags.length > 0) skillFm.tags = tags

      const skillContent = serializeFrontmatterFile(skillFm, skill.content || '')
      const safeFileName = (skill.display_name || skill.name).replace(/[/\\:*?"<>|]/g, '_')
      fs.writeFileSync(path.join(agentDir, 'skills', `${safeFileName}.md`), skillContent, 'utf-8')
    }

    return agentDir
  }

  /**
   * 递归写入 Agent 目录。
   */
  private writeAgentDir(parentDir: string, def: AgentDefinition): void {
    const agentDir = path.join(parentDir, def.name)
    fs.mkdirSync(agentDir, { recursive: true })
    fs.mkdirSync(path.join(agentDir, 'skills'), { recursive: true })

    // 构建 frontmatter
    const fm: Record<string, unknown> = {
      name: def.name,
      display_name: def.displayName,
      avatar: def.avatar,
      role: def.role,
      personality: def.personality,
    }
    if (def.allowedTools.length > 0) fm.allowed_tools = def.allowedTools
    fm.is_active = true

    const content = serializeFrontmatterFile(fm, def.systemPrompt)
    fs.writeFileSync(path.join(agentDir, 'profile.md'), content, 'utf-8')

    // 递归写入下属
    if (def.subordinates && def.subordinates.length > 0) {
      const subsDir = path.join(agentDir, 'subordinates')
      fs.mkdirSync(subsDir, { recursive: true })
      for (const sub of def.subordinates) {
        this.writeAgentDir(subsDir, sub)
      }
    }
  }
}
