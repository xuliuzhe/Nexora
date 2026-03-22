import type { ChannelPlugin, IncomingMessage, OutgoingMessage, ChannelConfig } from './types'
import type { SessionManager } from './SessionManager'
import type { MemoryRetriever } from '../memory/MemoryRetriever'
import type { MemorySummarizer } from '../memory/MemorySummarizer'
import type { LongTermMemory } from '../memory/LongTermMemory'
import type { createWorkspaceRepo } from '../database/repositories/workspaceRepo'
import { createChildLogger } from '../logger'

const log = createChildLogger('channel-manager')

const TIMEOUT_MS = 120_000

type WorkspaceRepo = ReturnType<typeof createWorkspaceRepo>

export class ChannelManager {
  private plugins = new Map<string, ChannelPlugin>()

  constructor(
    private sessionManager: SessionManager,
    private memoryRetrieverFactory: (userId: string, workspaceId: string) => MemoryRetriever,
    private memorySummarizerFactory: () => MemorySummarizer,
    private longTermMemoryFactory: (userId: string, workspaceId: string) => LongTermMemory,
    private workspaceRepo: WorkspaceRepo
  ) {}

  registerPlugin(plugin: ChannelPlugin): void {
    this.plugins.set(plugin.name, plugin)
    plugin.onMessage((msg) => this.handleIncoming(msg))
  }

  async startAll(configs: ChannelConfig[]): Promise<void> {
    for (const conf of configs) {
      if (!conf.enabled) continue
      const plugin = this.plugins.get(conf.name)
      if (!plugin) continue
      try {
        await plugin.initialize(conf.config)
        await plugin.start()
        log.info({ channel: conf.name }, 'Channel started')
      } catch (err) {
        log.error({ err, channel: conf.name }, 'Channel start failed')
      }
    }
  }

  async stopAll(): Promise<void> {
    for (const plugin of this.plugins.values()) {
      if (plugin.getStatus() === 'running') {
        await plugin.stop()
      }
    }
  }

  getStatus(): Record<string, string> {
    const status: Record<string, string> = {}
    for (const [name, plugin] of this.plugins) {
      status[name] = plugin.getStatus()
    }
    return status
  }

  private async handleIncoming(msg: IncomingMessage): Promise<void> {
    log.info({ channel: msg.channelName, user: msg.channelUserId }, 'Incoming message')

    const session = await this.sessionManager.getCoordinator(msg.channelName, msg.channelUserId)
    if (!session) {
      await this.reply(msg, { type: 'text', content: '未授权，请联系管理员绑定账号。' })
      return
    }

    if (msg.isSlashCommand || msg.text.startsWith('/')) {
      await this.handleSlashCommand(msg, session)
      return
    }

    const retriever = this.memoryRetrieverFactory(session.userId, session.workspaceId)
    const memories = await retriever.getRelevantContext(session.userId, msg.text, session.workspaceId)

    await this.sendProgress(msg, '正在思考...')

    const abortController = new AbortController()
    const timeout = setTimeout(() => {
      abortController.abort()
      log.warn({ userId: session.userId }, 'Task timed out')
    }, TIMEOUT_MS)

    try {
      const context = {
        userId: session.userId,
        workspaceId: session.workspaceId,
        conversationId: `${msg.channelName}:${msg.channelUserId}`,
        llmClient: null as any,
        memories,
        abortSignal: abortController.signal
      }
      const response = await session.coordinator.handleMessage(msg.text, context)
      clearTimeout(timeout)

      await this.reply(msg, { type: 'markdown', content: response, replyToMessageId: msg.messageId })

      await this.autoSummarize(session.userId, session.workspaceId, msg.text, response)
    } catch (err: any) {
      clearTimeout(timeout)
      if (err.name === 'AbortError') {
        await this.reply(msg, { type: 'text', content: '处理超时（2分钟），请简化问题后重试。' })
      } else {
        log.error({ err }, 'Message handling failed')
        await this.reply(msg, { type: 'text', content: '处理出错，请稍后重试。' })
      }
    }
  }

  private async handleSlashCommand(
    msg: IncomingMessage,
    session: { userId: string; workspaceId: string; coordinator: any }
  ): Promise<void> {
    const [cmd, ...args] = msg.text.trim().split(/\s+/)
    switch (cmd.toLowerCase()) {
      case '/help':
        await this.reply(msg, { type: 'text', content:
          '可用命令:\n/help - 帮助\n/status - 查看当前状态\n/cancel - 取消正在执行的任务\n/memory - 查看最近记忆\n/ws list - 列出工作区\n/ws switch <名称> - 切换工作区\n/ws create <名称> - 创建新工作区'
        })
        break
      case '/status':
        await this.reply(msg, { type: 'text', content: `当前状态: 运行中\n当前工作区: ${session.workspaceId}` })
        break
      case '/cancel':
        session.coordinator.cancelAll()
        await this.reply(msg, { type: 'text', content: '已取消所有正在执行的任务。' })
        break
      case '/ws':
        await this.handleWsCommand(msg, session, args)
        break
      default:
        await this.reply(msg, { type: 'text', content: `未知命令: ${cmd}，输入 /help 查看帮助` })
    }
  }

  private async handleWsCommand(
    msg: IncomingMessage,
    session: { userId: string; workspaceId: string; coordinator: any },
    args: string[]
  ): Promise<void> {
    const subCmd = args[0]?.toLowerCase()

    switch (subCmd) {
      case 'list': {
        const workspaces = this.workspaceRepo.getByUserId(session.userId)
        if (workspaces.length === 0) {
          await this.reply(msg, { type: 'text', content: '暂无工作区' })
          return
        }
        const lines = workspaces.map(ws =>
          `${ws.id === session.workspaceId ? '→ ' : '  '}${ws.name}${ws.is_default ? ' (默认)' : ''}`
        )
        await this.reply(msg, { type: 'text', content: `工作区列表:\n${lines.join('\n')}` })
        break
      }
      case 'switch': {
        const name = args.slice(1).join(' ')
        if (!name) {
          await this.reply(msg, { type: 'text', content: '请指定工作区名称: /ws switch <名称>' })
          return
        }
        const workspaces = this.workspaceRepo.getByUserId(session.userId)
        const target = workspaces.find(ws => ws.name === name)
        if (!target) {
          await this.reply(msg, { type: 'text', content: `未找到工作区: ${name}` })
          return
        }
        // Clear current session so next message uses new workspace
        this.sessionManager.clearSession(msg.channelName, msg.channelUserId, session.workspaceId)
        await this.reply(msg, { type: 'text', content: `已切换到工作区: ${target.name}` })
        break
      }
      case 'create': {
        const name = args.slice(1).join(' ')
        if (!name) {
          await this.reply(msg, { type: 'text', content: '请指定名称: /ws create <名称>' })
          return
        }
        const ws = this.workspaceRepo.create(session.userId, name)
        await this.reply(msg, { type: 'text', content: `工作区已创建: ${ws.name}` })
        break
      }
      default:
        await this.reply(msg, { type: 'text', content: '工作区命令:\n/ws list - 列出工作区\n/ws switch <名称> - 切换工作区\n/ws create <名称> - 创建新工作区' })
    }
  }

  private async sendProgress(msg: IncomingMessage, text: string): Promise<void> {
    const plugin = this.plugins.get(msg.channelName)
    if (plugin) {
      await plugin.sendMessage(msg.channelUserId, {
        type: 'text', content: text, replyToMessageId: msg.messageId
      })
    }
  }

  private async autoSummarize(userId: string, workspaceId: string, input: string, output: string): Promise<void> {
    try {
      const summarizer = this.memorySummarizerFactory()
      const summary = await summarizer.summarizeTaskResult(output, input)
      const ltm = this.longTermMemoryFactory(userId, workspaceId)
      await ltm.store({
        userId,
        workspaceId,
        category: summary.category,
        content: summary.content,
        keywords: summary.keywords,
        importance: summary.importance
      })
    } catch (err) {
      log.warn({ err }, 'Auto-summarize failed (non-critical)')
    }
  }

  private async reply(msg: IncomingMessage, content: OutgoingMessage): Promise<void> {
    const plugin = this.plugins.get(msg.channelName)
    if (plugin) {
      await plugin.sendMessage(msg.channelUserId, { ...content, replyToMessageId: msg.messageId })
    }
  }
}
