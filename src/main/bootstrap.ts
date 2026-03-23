import { createDatabase } from './database/connection'
import { runMigrations } from './database/migrations'
import { createUserRepo } from './database/repositories/userRepo'
import { createUserChannelRepo } from './database/repositories/userChannelRepo'
import { createMemoryRepo } from './database/repositories/memoryRepo'
import { createAgentConfigRepo } from './database/repositories/agentConfigRepo'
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
import { CoordinatorAgent } from './agent/CoordinatorAgent'
import { CodingAgent } from './agent/builtin/CodingAgent'
import { ResearchAgent } from './agent/builtin/ResearchAgent'
import { FileAgent } from './agent/builtin/FileAgent'
import { SummaryAgent } from './agent/builtin/SummaryAgent'
import { BUILTIN_TEMPLATES } from './agent/templates/builtinTemplates'
import { LongTermMemory } from './memory/LongTermMemory'
import { ShortTermMemory } from './memory/ShortTermMemory'
import { MemoryRetriever } from './memory/MemoryRetriever'
import { MemorySummarizer } from './memory/MemorySummarizer'
import { WorkerPool } from './worker/WorkerPool'
import { registerAllBridges } from './bridge'
import { createChildLogger } from './logger'
import { ToolRegistry } from './tool/ToolRegistry'
import { RunCommandTool } from './tool/builtin/RunCommandTool'
import { FileOperationTool } from './tool/builtin/FileOperationTool'
import { HttpRequestTool } from './tool/builtin/HttpRequestTool'
import { emitToRenderer } from './bridge/eventEmitter'
import { IPC } from '../shared/ipcChannels'
import { createChatRepo } from './database/repositories/chatRepo'
import { ChatService } from './chat/ChatService'
import { ChatEventEmitter } from './chat/ChatEventEmitter'

const log = createChildLogger('bootstrap')

export interface AppConfig {
  dbPath: string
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
  log.info({ tools: toolRegistry.list() }, 'Tool registry initialized')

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
  const memoryRetrieverFactory = (_userId: string, _workspaceId: string) => {
    const longTerm = new LongTermMemory(repos.memory)
    const shortTerm = new ShortTermMemory()
    return new MemoryRetriever(shortTerm, longTerm)
  }
  const memorySummarizerFactory = () => new MemorySummarizer(routerClient)
  const longTermMemoryFactory = (_userId: string, _workspaceId: string) => new LongTermMemory(repos.memory)

  // 5. Coordinator factory
  const coordinatorFactory = (userId: string) => {
    const coordinator = new CoordinatorAgent(userId, routerClient, executorClient)
    coordinator.setWorkerPool(workerPool)
    coordinator.setToolRegistry(toolRegistry)
    // Register builtin agents
    coordinator.registry.register(new CodingAgent(coordinator.bus))
    coordinator.registry.register(new ResearchAgent(coordinator.bus))
    coordinator.registry.register(new FileAgent(coordinator.bus))
    coordinator.registry.register(new SummaryAgent(coordinator.bus))
    // Register templates
    for (const template of BUILTIN_TEMPLATES) {
      coordinator.registry.registerTemplate(template)
    }
    coordinator.refreshClassifier()
    return coordinator
  }

  // 5.5 Chat service
  const chatEmitter = new ChatEventEmitter()
  const chatService = new ChatService(repos.chat, coordinatorFactory, chatEmitter)
  log.info('Chat service initialized')

  // 6. Channel system (workspace-aware)
  const sessionManager = new SessionManager(repos.userChannel, repos.workspace, coordinatorFactory)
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
    ...repos, sessionManager, channelManager, costTracker, chatService
  })
  log.info('IPC bridges registered')

  log.info('Nexora started successfully')

  return { db, channelManager, sessionManager, workerPool, repos, costTracker, chatService }
}
