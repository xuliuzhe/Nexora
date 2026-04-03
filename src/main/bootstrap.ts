import path from 'path'
import { createDatabase } from './database/connection'
import { runMigrations } from './database/migrations'
import { createUserRepo } from './database/repositories/userRepo'
import { createUserChannelRepo } from './database/repositories/userChannelRepo'
import { createMemoryRepo } from './database/repositories/memoryRepo'
import { createAgentConfigRepo } from './database/repositories/agentConfigRepo'
import { createAgentRepo } from './database/repositories/agentRepo'
import { createAgentSkillRepo } from './database/repositories/agentSkillRepo'
import { createTaskLogRepo } from './database/repositories/taskLogRepo'
import { createConversationRepo } from './database/repositories/conversationRepo'
import { createMessageRepo } from './database/repositories/messageRepo'
import { createWorkspaceRepo } from './database/repositories/workspaceRepo'
import { createDualClients } from './llm/ClientFactory'
import { resolveModelConfig } from './llm/ConfigResolver'
import type { LLMClientConfig } from './llm/types'
import { CostTracker } from './llm/CostTracker'
import { ChannelManager } from './channel/ChannelManager'
import { SessionManager } from './channel/SessionManager'
import { FeishuPlugin } from './channel/plugins/feishu/FeishuPlugin'
import { DirectorAgent } from './agent/DirectorAgent'
import { ResearchManager } from './agent/builtin/managers/ResearchManager'
import { DevManager } from './agent/builtin/managers/DevManager'
import { ContentManager } from './agent/builtin/managers/ContentManager'
import { DataManager } from './agent/builtin/managers/DataManager'
import { ScriptManager } from './agent/builtin/managers/ScriptManager'
import { CodingAgent } from './agent/builtin/CodingAgent'
import { ResearchAgent } from './agent/builtin/ResearchAgent'
import { FileAgent } from './agent/builtin/FileAgent'
import { SummaryAgent } from './agent/builtin/SummaryAgent'
import { TestAgent } from './agent/builtin/workers/TestAgent'
import { DesignAgent } from './agent/builtin/workers/DesignAgent'
import { ETLAgent } from './agent/builtin/workers/ETLAgent'
import { VizAgent } from './agent/builtin/workers/VizAgent'
import { ScriptWriterAgent } from './agent/builtin/workers/ScriptWriterAgent'
import { LongTermMemory } from './memory/LongTermMemory'
import { ShortTermMemory } from './memory/ShortTermMemory'
import { MemoryRetriever } from './memory/MemoryRetriever'
import { MemorySummarizer } from './memory/MemorySummarizer'
import { MemoryExtractor } from './memory/MemoryExtractor'
import { MemoryUpdateQueue } from './memory/MemoryUpdateQueue'
import { AgentMemory } from './memory/AgentMemory'
import { WorkerPool } from './worker/WorkerPool'
import { registerAllBridges } from './bridge'
import { registerSkillBridge } from './bridge/skillBridge'
import { createChildLogger } from './logger'
import { ToolRegistry } from './tool/ToolRegistry'
import { RunCommandTool } from './tool/builtin/RunCommandTool'
import { FileOperationTool } from './tool/builtin/FileOperationTool'
import { HttpRequestTool } from './tool/builtin/HttpRequestTool'
import { WriteScriptTool } from './tool/builtin/WriteScriptTool'
import { ListScriptsTool } from './tool/builtin/ListScriptsTool'
import { TestScriptTool } from './tool/builtin/TestScriptTool'
import { ExternalToolManagerTool } from './tool/builtin/ExternalToolManagerTool'
import { emitToRenderer } from './bridge/eventEmitter'
import { registerAgentEventRelay } from './bridge/agentEventRelay'
import { IPC } from '../shared/ipcChannels'
import { createChatRepo } from './database/repositories/chatRepo'
import { ChatService } from './chat/ChatService'
import { ChatEventEmitter } from './chat/ChatEventEmitter'
import { SkillLoader } from './skill/SkillLoader'
import { createSkillRepo } from './database/repositories/skillRepo'
import { createSkillVersionRepo } from './database/repositories/skillVersionRepo'
import { createSkillProposalRepo } from './database/repositories/skillProposalRepo'
import { ProposeSkillUpdateTool } from './tool/builtin/ProposeSkillUpdateTool'
import { createTraceRepo } from './database/repositories/traceRepo'
import { createSpanRepo } from './database/repositories/spanRepo'
import { TraceLogger } from './log/TraceLogger'
import { registerTraceBridge } from './bridge/traceBridge'
import { AgentProfileLoader } from './agent/AgentProfileLoader'
import { AgentProfileSync } from './agent/AgentProfileSync'
import { AgentProfileScaffolder } from './agent/AgentProfileScaffolder'
import { AgentProfileWriter } from './agent/AgentProfileWriter'
import { registerAgentProfileBridge } from './bridge/agentProfileBridge'
import { AgentConfigAssistant } from './agent/AgentConfigAssistant'
import { registerAgentConfigChatBridge } from './bridge/agentConfigChatBridge'
import { ScriptLoader } from './script/ScriptLoader'

const log = createChildLogger('bootstrap')

export interface AppConfig {
  dbPath: string
  skillsPath?: string
  agentWorkspacePath?: string
  llm: {
    router: Partial<LLMClientConfig>
    executor: Partial<LLMClientConfig>
  }
  channels: Array<{ name: string; enabled: boolean; config: Record<string, unknown> }>
  workerPoolSize?: number
}

export async function bootstrap(config: AppConfig) {
  log.info('Starting Nexora (灵枢)...')

  // 1. Database
  const db = createDatabase(config.dbPath)
  runMigrations(db)
  const repos = {
    user: createUserRepo(db),
    userChannel: createUserChannelRepo(db),
    conversation: createConversationRepo(db),
    message: createMessageRepo(db),
    memory: createMemoryRepo(db),
    agentConfig: createAgentConfigRepo(db),
    taskLog: createTaskLogRepo(db),
    workspace: createWorkspaceRepo(db),
    chat: createChatRepo(db)
  }
  log.info('Database initialized')

  const traceRepo = createTraceRepo(db)
  const spanRepo = createSpanRepo(db)
  const traceLogger = new TraceLogger(traceRepo, spanRepo)
  log.info('TraceLogger initialized')

  const agentRepo = createAgentRepo(db)
  const agentSkillRepo = createAgentSkillRepo(db)
  log.info('Agent repos initialized')

  // 2. LLM clients (dual: cheap router + strong executor) with auto-fallback
  const resolvedConfig = resolveModelConfig(config.llm)
  const { routerClient, executorClient } = createDualClients(resolvedConfig)
  const costTracker = new CostTracker()
  log.info('LLM clients created')

  // 2.5 Tool registry
  const toolRegistry = new ToolRegistry()
  toolRegistry.register(new RunCommandTool())
  toolRegistry.register(new FileOperationTool())
  toolRegistry.register(new HttpRequestTool())

  // 3. Worker thread pool
  const workerPool = new WorkerPool(config.workerPoolSize ?? 3, {
    provider: resolvedConfig.executor.provider,
    apiKeys: resolvedConfig.executor.apiKeys,
    baseUrl: resolvedConfig.executor.baseUrl,
    model: resolvedConfig.executor.defaultModel
  }, undefined, toolRegistry)
  workerPool.start()
  log.info('Worker pool started')
  workerPool.setProgressHandler((event) => {
    emitToRenderer(IPC.EVENT_TOOL_PROGRESS, event)
  })

  // 4. Memory system factories (workspace-aware)
  const agentMemory = new AgentMemory(db)
  const memoryExtractor = new MemoryExtractor(routerClient)
  const longTermMemoryForQueue = new LongTermMemory(repos.memory)
  const memoryUpdateQueue = new MemoryUpdateQueue(
    memoryExtractor,
    async (facts) => {
      for (const fact of facts) {
        await longTermMemoryForQueue.store({
          userId: 'system',
          category: fact.category,
          content: fact.content,
          keywords: fact.content.slice(0, 100),
          importance: Math.round(fact.confidence * 10)
        })
      }
    }
  )

  const memoryRetrieverFactory = (_userId: string, _workspaceId: string) => {
    const longTerm = new LongTermMemory(repos.memory)
    const shortTerm = new ShortTermMemory()
    return new MemoryRetriever(shortTerm, longTerm, agentMemory)
  }
  const memorySummarizerFactory = () => new MemorySummarizer(routerClient)
  const longTermMemoryFactory = (_userId: string, _workspaceId: string) => new LongTermMemory(repos.memory)

  // 5. Director factory
  const directorFactory = (userId: string): DirectorAgent => {
    const director = new DirectorAgent(userId, routerClient, executorClient, agentMemory)
    director.setWorkerPool(workerPool)
    director.setToolRegistry(toolRegistry)

    // ResearchManager with ResearchAgent + SummaryAgent workers
    const researchMgr = new ResearchManager(director.bus, { directorName: director.name })
    const researchAgent = new ResearchAgent(director.bus)
    const researchScripts = scriptLoader.getScriptsByAgent('research')
    log.info({ count: researchScripts.length, scripts: researchScripts.map(s => ({ name: s.metadata.name, keywords: s.metadata.keywords.slice(0, 5) })) }, 'Loading scripts for research agent')
    researchAgent.setScripts(researchScripts)
    researchMgr.registerWorker(researchAgent)

    const summaryAgent = new SummaryAgent(director.bus)
    summaryAgent.setScripts(scriptLoader.getScriptsByAgent('summary'))
    researchMgr.registerWorker(summaryAgent)

    director.registerManager(researchMgr)

    // DevManager with CodingAgent + FileAgent + TestAgent workers
    const devMgr = new DevManager(director.bus, { directorName: director.name })
    const codingAgent = new CodingAgent(director.bus)
    codingAgent.setScripts(scriptLoader.getScriptsByAgent('coding'))
    devMgr.registerWorker(codingAgent)

    const fileAgent = new FileAgent(director.bus)
    fileAgent.setScripts(scriptLoader.getScriptsByAgent('file'))
    devMgr.registerWorker(fileAgent)

    const testAgent = new TestAgent(director.bus)
    testAgent.setScripts(scriptLoader.getScriptsByAgent('test_agent'))
    devMgr.registerWorker(testAgent)

    director.registerManager(devMgr)

    // ContentManager with DesignAgent worker
    const contentMgr = new ContentManager(director.bus, { directorName: director.name })
    const designAgent = new DesignAgent(director.bus)
    designAgent.setScripts(scriptLoader.getScriptsByAgent('design_agent'))
    contentMgr.registerWorker(designAgent)

    director.registerManager(contentMgr)

    // DataManager with ETLAgent + VizAgent workers
    const dataMgr = new DataManager(director.bus, { directorName: director.name })
    const etlAgent = new ETLAgent(director.bus)
    etlAgent.setScripts(scriptLoader.getScriptsByAgent('etl_agent'))
    dataMgr.registerWorker(etlAgent)

    const vizAgent = new VizAgent(director.bus)
    vizAgent.setScripts(scriptLoader.getScriptsByAgent('viz_agent'))
    dataMgr.registerWorker(vizAgent)

    director.registerManager(dataMgr)

    // ScriptManager with ScriptWriterAgent worker
    const scriptMgr = new ScriptManager(director.bus, { directorName: director.name })
    const scriptWriterAgent = new ScriptWriterAgent(director.bus)
    scriptWriterAgent.setScripts(scriptLoader.getScriptsByAgent('script_writer'))
    scriptMgr.registerWorker(scriptWriterAgent)
    director.registerManager(scriptMgr)

    director.registerHierarchy()
    director.refreshClassifier()

    // Forward all AgentBus events to the renderer in real-time
    registerAgentEventRelay(director.bus)

    return director
  }

  // 5.5 Chat service
  const chatEmitter = new ChatEventEmitter()
  const chatService = new ChatService(repos.chat, directorFactory, chatEmitter, agentRepo)
  log.info('Chat service initialized')

  // 5.6 Skill system
  const skillsPath = config.skillsPath ?? path.join(__dirname, '..', 'skills')
  const skillLoader = new SkillLoader(skillsPath)
  skillLoader.loadAll()
  const skillRepo = createSkillRepo(db)
  const skillVersionRepo = createSkillVersionRepo(db)
  const skillProposalRepo = createSkillProposalRepo(db)

  // Sync file skills to database on startup
  const fileSkills = skillLoader.getAll()
  for (const skill of fileSkills) {
    const existing = skillRepo.getByNameAndWorkspace(skill.name)
    if (!existing) {
      skillRepo.create({
        name: skill.name, displayName: skill.name, description: skill.description,
        content: skill.content, source: skill.category === 'builtin' ? 'builtin' : 'file',
        filePath: skill.skillFile,
        tags: JSON.stringify(skill.tags),
        allowedTools: JSON.stringify(skill.allowedTools),
        allowedAgents: JSON.stringify(skill.allowedAgents),
      })
    } else if (existing.source === 'file' || existing.source === 'builtin') {
      if (existing.content !== skill.content) {
        skillRepo.updateContent(existing.id, skill.content, 'File sync on startup')
      }
    }
  }
  log.info({ count: fileSkills.length }, 'File skills synced to database')

  toolRegistry.register(new ProposeSkillUpdateTool(skillRepo, skillProposalRepo))
  log.info({ tools: toolRegistry.list() }, 'Tool registry initialized')

  // 5.7 Agent Profile system
  const agentWorkspacePath = config.agentWorkspacePath ?? path.join(__dirname, '..', 'agent-workspace')
  const profileLoader = new AgentProfileLoader(agentWorkspacePath)
  const profileSync = new AgentProfileSync(agentRepo, skillRepo, agentSkillRepo)
  const profileScaffolder = new AgentProfileScaffolder(agentWorkspacePath)
  const profileWriter = new AgentProfileWriter()

  if (!profileScaffolder.isInitialized()) {
    log.info('Agent profile directory not found, scaffolding from builtin hierarchy...')
    profileScaffolder.scaffoldFromBuiltinHierarchy()
  }

  const agentProfiles = profileLoader.loadAll()

  // 5.7.1 Script Loader - 加载所有 Agent 的脚本
  const scriptLoader = new ScriptLoader()
  scriptLoader.loadAllFromDirectory(agentWorkspacePath)
  log.info({ totalScripts: scriptLoader.getAllScripts().length }, 'Scripts loaded')

  // 5.7.2 Script Tools - 注册脚本管理工具
  toolRegistry.register(new WriteScriptTool(agentWorkspacePath))
  toolRegistry.register(new ListScriptsTool(scriptLoader))
  toolRegistry.register(new TestScriptTool(scriptLoader))
  log.info('Script management tools registered')

  // 5.7.3 External Tool Manager - 管理外部 CLI 工具
  toolRegistry.register(new ExternalToolManagerTool())
  log.info('External tool manager registered')

  // 5.8 Agent Config Assistant
  const agentConfigAssistant = new AgentConfigAssistant(
    executorClient, // 使用 executor 客户端
    agentRepo,
    skillRepo
  )
  log.info('Agent Config Assistant initialized')
  if (agentProfiles.length > 0) {
    const syncResult = profileSync.syncAll(agentProfiles)
    log.info(
      { created: syncResult.created, updated: syncResult.updated, skills: syncResult.localSkillsSynced, errors: syncResult.errors.length },
      'Agent profiles synced from files'
    )
  }

  // 6. Channel system (workspace-aware)
  const sessionManager = new SessionManager(repos.userChannel, repos.workspace, directorFactory)
  const channelManager = new ChannelManager(
    sessionManager, memoryRetrieverFactory,
    memorySummarizerFactory, longTermMemoryFactory,
    repos.workspace
  )
  channelManager.registerPlugin(new FeishuPlugin())

  // 7. Start channels
  await channelManager.startAll(config.channels)
  log.info('Channels started')

  // 8. IPC Bridges
  registerAllBridges({
    ...repos,
    agentRepo,
    agentSkillRepo,
    sessionManager,
    channelManager,
    costTracker,
    chatService
  })
  registerSkillBridge({ skillRepo, skillVersionRepo, skillProposalRepo, skillLoader })
  registerTraceBridge({ traceRepo, spanRepo, traceLogger })
  registerAgentProfileBridge({
    profileLoader, profileSync, profileScaffolder, profileWriter,
    agentRepo, skillRepo, agentSkillRepo, rootPath: agentWorkspacePath,
  })
  registerAgentConfigChatBridge({ assistant: agentConfigAssistant })
  log.info('IPC bridges registered')

  log.info('Nexora started successfully')

  return { db, channelManager, sessionManager, workerPool, repos, costTracker, chatService }
}
