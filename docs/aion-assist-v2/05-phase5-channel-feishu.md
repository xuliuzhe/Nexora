# Phase 5: Channel 插件架构 + 飞书接入

## Chunk 5: 飞书 Day 1 体验 — 进度卡片 + Slash 命令 + 超时处理

> **产品经理建议：** 飞书体验是核心，Day 1 必须有进度卡片和 slash 命令
> **架构师建议：** Channel 抽象层保持可扩展

---

### Task 5.1: Channel 抽象层

**Files:**
- Create: `src/main/channel/types.ts`
- Create: `src/main/channel/ChannelManager.ts`
- Create: `src/main/channel/SessionManager.ts`
- Create: `src/main/channel/dedup.ts`
- Create: `src/main/channel/index.ts`
- Create: `src/main/auth/tokenAuth.ts`
- Test: `tests/unit/channel/`

- [ ] **Step 1: 定义 Channel 统一接口（含进度回调）**

```typescript
// src/main/channel/types.ts

/** 所有渠道插件必须实现此接口 */
export interface ChannelPlugin {
  readonly name: string

  initialize(config: Record<string, unknown>): Promise<void>
  start(): Promise<void>
  stop(): Promise<void>

  /** 发送消息 */
  sendMessage(channelUserId: string, content: OutgoingMessage): Promise<void>

  /** 更新已发送的消息（用于进度更新） */
  updateMessage?(messageId: string, content: OutgoingMessage): Promise<void>

  onMessage(handler: (message: IncomingMessage) => void): void
  getStatus(): ChannelPluginStatus
}

/** 统一入站消息格式 */
export interface IncomingMessage {
  channelName: string
  channelUserId: string
  text: string
  messageId: string
  replyToken?: string
  isSlashCommand: boolean    // 是否是 slash 命令
  metadata: Record<string, unknown>
}

/** 统一出站消息格式 */
export interface OutgoingMessage {
  type: 'text' | 'markdown' | 'card'
  content: string
  replyToMessageId?: string
  metadata?: Record<string, unknown>
}

export type ChannelPluginStatus = 'stopped' | 'initializing' | 'running' | 'error'

export interface ChannelConfig {
  name: string
  enabled: boolean
  config: Record<string, unknown>
}
```

- [ ] **Step 2: 实现消息去重**

```typescript
// src/main/channel/dedup.ts
export class MessageDedup {
  private seen = new Map<string, number>()
  private ttlMs: number
  private cleanupTimer: ReturnType<typeof setInterval>

  constructor(ttlMs = 5 * 60 * 1000) {
    this.ttlMs = ttlMs
    this.cleanupTimer = setInterval(() => this.cleanup(), 60_000)
  }

  isDuplicate(eventId: string): boolean {
    if (this.seen.has(eventId)) return true
    this.seen.set(eventId, Date.now())
    return false
  }

  dispose(): void {
    clearInterval(this.cleanupTimer)
    this.seen.clear()
  }

  private cleanup(): void {
    const now = Date.now()
    for (const [id, ts] of this.seen) {
      if (now - ts > this.ttlMs) this.seen.delete(id)
    }
  }
}
```

- [ ] **Step 3: 实现 SessionManager**

```typescript
// src/main/channel/SessionManager.ts
import type { CoordinatorAgent } from '../agent/CoordinatorAgent'
import type { createUserChannelRepo } from '../database/repositories/userChannelRepo'
import { createChildLogger } from '../logger'

const log = createChildLogger('session')

type UserChannelRepo = ReturnType<typeof createUserChannelRepo>

interface Session {
  userId: string
  coordinator: CoordinatorAgent
  lastActivity: number
}

export class SessionManager {
  private sessions = new Map<string, Session>()
  private staleTimeoutMs: number
  private cleanupTimer: ReturnType<typeof setInterval>

  constructor(
    private userChannelRepo: UserChannelRepo,
    private coordinatorFactory: (userId: string) => CoordinatorAgent,
    staleTimeoutMs = 24 * 60 * 60 * 1000
  ) {
    this.staleTimeoutMs = staleTimeoutMs
    this.cleanupTimer = setInterval(() => this.cleanupStale(), 60 * 60 * 1000)
  }

  async getCoordinator(channelName: string, channelUserId: string): Promise<{
    userId: string; coordinator: CoordinatorAgent
  } | null> {
    const sessionKey = `${channelName}:${channelUserId}`

    const existing = this.sessions.get(sessionKey)
    if (existing) {
      existing.lastActivity = Date.now()
      return { userId: existing.userId, coordinator: existing.coordinator }
    }

    const binding = this.userChannelRepo.getByChannel(channelName, channelUserId)
    if (!binding) return null

    const coordinator = this.coordinatorFactory(binding.user_id)
    this.sessions.set(sessionKey, {
      userId: binding.user_id,
      coordinator,
      lastActivity: Date.now()
    })
    log.info({ sessionKey, userId: binding.user_id }, 'New session created')
    return { userId: binding.user_id, coordinator }
  }

  getActiveCount(): number {
    return this.sessions.size
  }

  clearSession(channelName: string, channelUserId: string): void {
    const key = `${channelName}:${channelUserId}`
    const session = this.sessions.get(key)
    if (session) {
      session.coordinator.dispose()
      this.sessions.delete(key)
    }
  }

  /** 优雅关闭所有 session */
  disposeAll(): void {
    for (const [key, session] of this.sessions) {
      session.coordinator.dispose()
    }
    this.sessions.clear()
    clearInterval(this.cleanupTimer)
    log.info('All sessions disposed')
  }

  private cleanupStale(): void {
    const now = Date.now()
    for (const [key, session] of this.sessions) {
      if (now - session.lastActivity > this.staleTimeoutMs) {
        session.coordinator.dispose()
        this.sessions.delete(key)
        log.info({ sessionKey: key }, 'Stale session cleaned up')
      }
    }
  }
}
```

- [ ] **Step 4: 实现 ChannelManager（含进度推送 + 超时处理）**

```typescript
// src/main/channel/ChannelManager.ts
import type { ChannelPlugin, IncomingMessage, OutgoingMessage, ChannelConfig } from './types'
import type { SessionManager } from './SessionManager'
import type { MemoryRetriever } from '../memory/MemoryRetriever'
import type { MemorySummarizer } from '../memory/MemorySummarizer'
import type { LongTermMemory } from '../memory/LongTermMemory'
import { createChildLogger } from '../logger'

const log = createChildLogger('channel-manager')

const TIMEOUT_MS = 120_000  // 2 分钟超时

export class ChannelManager {
  private plugins = new Map<string, ChannelPlugin>()

  constructor(
    private sessionManager: SessionManager,
    private memoryRetrieverFactory: (userId: string) => MemoryRetriever,
    private memorySummarizerFactory: () => MemorySummarizer,
    private longTermMemoryFactory: (userId: string) => LongTermMemory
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

    // 1. 认证
    const session = await this.sessionManager.getCoordinator(msg.channelName, msg.channelUserId)
    if (!session) {
      await this.reply(msg, { type: 'text', content: '未授权，请联系管理员绑定账号。' })
      return
    }

    // 2. Slash 命令（产品经理建议）
    if (msg.isSlashCommand || msg.text.startsWith('/')) {
      await this.handleSlashCommand(msg, session)
      return
    }

    // 3. 获取记忆
    const retriever = this.memoryRetrieverFactory(session.userId)
    const memories = await retriever.getRelevantContext(session.userId, msg.text)

    // 4. 发送"处理中"进度卡片
    const progressMsgId = await this.sendProgress(msg, '正在思考...')

    // 5. 超时控制
    const abortController = new AbortController()
    const timeout = setTimeout(() => {
      abortController.abort()
      log.warn({ userId: session.userId }, 'Task timed out')
    }, TIMEOUT_MS)

    try {
      // 6. 调度 Agent 处理
      const context = {
        userId: session.userId,
        conversationId: `${msg.channelName}:${msg.channelUserId}`,
        llmClient: null as any,  // Coordinator 内部有 client
        memories,
        abortSignal: abortController.signal
      }
      const response = await session.coordinator.handleMessage(msg.text, context)
      clearTimeout(timeout)

      // 7. 回复结果
      await this.reply(msg, { type: 'markdown', content: response, replyToMessageId: msg.messageId })

      // 8. 自动总结写入记忆
      await this.autoSummarize(session.userId, msg.text, response)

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

  /** Slash 命令处理（产品经理建议） */
  private async handleSlashCommand(
    msg: IncomingMessage,
    session: { userId: string; coordinator: any }
  ): Promise<void> {
    const [cmd, ...args] = msg.text.trim().split(/\s+/)
    switch (cmd.toLowerCase()) {
      case '/help':
        await this.reply(msg, { type: 'text', content:
          '可用命令:\n/help - 帮助\n/status - 查看当前状态\n/cancel - 取消正在执行的任务\n/memory - 查看最近记忆'
        })
        break
      case '/status':
        const limiterStatus = session.coordinator.limiter?.getStatus?.() ?? { running: 0, queued: 0 }
        await this.reply(msg, { type: 'text', content:
          `当前状态:\n执行中: ${limiterStatus.running}\n排队中: ${limiterStatus.queued}`
        })
        break
      case '/cancel':
        session.coordinator.cancelAll()
        await this.reply(msg, { type: 'text', content: '已取消所有正在执行的任务。' })
        break
      default:
        await this.reply(msg, { type: 'text', content: `未知命令: ${cmd}，输入 /help 查看帮助` })
    }
  }

  /** 发送进度消息 */
  private async sendProgress(msg: IncomingMessage, text: string): Promise<string | undefined> {
    const plugin = this.plugins.get(msg.channelName)
    if (plugin) {
      await plugin.sendMessage(msg.channelUserId, {
        type: 'text', content: text, replyToMessageId: msg.messageId
      })
    }
    return undefined
  }

  /** 自动总结写入长期记忆 */
  private async autoSummarize(userId: string, input: string, output: string): Promise<void> {
    try {
      const summarizer = this.memorySummarizerFactory()
      const summary = await summarizer.summarizeTaskResult(output, input)
      const ltm = this.longTermMemoryFactory(userId)
      await ltm.store({
        userId,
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
```

- [ ] **Step 5: 实现 Token 认证**

```typescript
// src/main/auth/tokenAuth.ts
import { randomBytes } from 'crypto'

export function generateToken(): string {
  return randomBytes(24).toString('hex')
}
```

- [ ] **Step 6: 写 ChannelManager + SessionManager 测试**

```typescript
// tests/unit/channel/channel-manager.test.ts
import { describe, it, expect, vi } from 'vitest'
// 使用 mock ChannelPlugin + mock CoordinatorAgent 验证:
// - 消息完整链路: plugin → ChannelManager → SessionManager → Coordinator → 回复
// - 未认证用户收到拒绝消息
// - slash 命令 /help /status /cancel 正确处理
// - 超时后返回超时提示
```

- [ ] **Step 7: 运行测试**

```bash
npx vitest run tests/unit/channel/
```

- [ ] **Step 8: Commit**

```bash
git add -A
git commit -m "feat: channel architecture - manager, session, dedup, slash commands, timeout handling"
```

---

### Task 5.2: 飞书插件（进度卡片 + slash 命令）

> **产品经理建议：** 进度卡片是飞书核心体验
> **设计师建议：** 用飞书卡片替代纯文本

**Files:**
- Create: `src/main/channel/plugins/feishu/FeishuPlugin.ts`
- Create: `src/main/channel/plugins/feishu/FeishuCardBuilder.ts`
- Create: `src/main/channel/plugins/feishu/FeishuSlashHandler.ts`
- Create: `src/main/channel/plugins/feishu/index.ts`
- Test: `tests/unit/channel/feishu.test.ts`

- [ ] **Step 1: 安装飞书 SDK**

```bash
npm install @larksuiteoapi/node-sdk
```

- [ ] **Step 2: 实现 FeishuCardBuilder（进度卡片 + 结果卡片）**

```typescript
// src/main/channel/plugins/feishu/FeishuCardBuilder.ts

export class FeishuCardBuilder {
  /** 构建进度卡片（实时更新） */
  static progressCard(title: string, status: string, agents?: { name: string; status: string }[]): string {
    const elements: any[] = [
      {
        tag: 'div',
        text: { tag: 'lark_md', content: `**状态:** ${status}` }
      }
    ]

    if (agents && agents.length > 0) {
      elements.push({
        tag: 'div',
        text: {
          tag: 'lark_md',
          content: agents.map(a =>
            `${a.status === 'running' ? '🔄' : a.status === 'completed' ? '✅' : '❌'} **${a.name}**: ${a.status}`
          ).join('\n')
        }
      })
    }

    return JSON.stringify({
      config: { wide_screen_mode: true },
      header: {
        title: { tag: 'plain_text', content: title },
        template: status === '处理中' ? 'blue' : status === '完成' ? 'green' : 'red'
      },
      elements
    })
  }

  /** 构建结果卡片 */
  static resultCard(title: string, summary: string, durationMs?: number): string {
    const elements: any[] = [
      { tag: 'div', text: { tag: 'lark_md', content: summary } }
    ]

    if (durationMs) {
      elements.push({
        tag: 'note',
        elements: [
          { tag: 'plain_text', content: `⏱ 耗时 ${(durationMs / 1000).toFixed(1)}s` }
        ]
      })
    }

    return JSON.stringify({
      config: { wide_screen_mode: true },
      header: {
        title: { tag: 'plain_text', content: title },
        template: 'green'
      },
      elements
    })
  }

  /** 构建错误卡片 */
  static errorCard(title: string, error: string): string {
    return JSON.stringify({
      config: { wide_screen_mode: true },
      header: {
        title: { tag: 'plain_text', content: title },
        template: 'red'
      },
      elements: [
        { tag: 'div', text: { tag: 'lark_md', content: `**错误:** ${error}` } }
      ]
    })
  }
}
```

- [ ] **Step 3: 实现 FeishuPlugin**

```typescript
// src/main/channel/plugins/feishu/FeishuPlugin.ts
import * as lark from '@larksuiteoapi/node-sdk'
import type { ChannelPlugin, IncomingMessage, OutgoingMessage, ChannelPluginStatus } from '../../types'
import { MessageDedup } from '../../dedup'
import { createChildLogger } from '../../../logger'

const log = createChildLogger('feishu')

export class FeishuPlugin implements ChannelPlugin {
  readonly name = 'feishu'
  private client: lark.Client | null = null
  private wsClient: lark.WSClient | null = null
  private dedup = new MessageDedup()
  private messageHandler: ((msg: IncomingMessage) => void) | null = null
  private status: ChannelPluginStatus = 'stopped'

  async initialize(config: Record<string, unknown>): Promise<void> {
    this.status = 'initializing'
    this.client = new lark.Client({
      appId: config.appId as string,
      appSecret: config.appSecret as string
    })
    log.info('Feishu plugin initialized')
  }

  onMessage(handler: (msg: IncomingMessage) => void): void {
    this.messageHandler = handler
  }

  async start(): Promise<void> {
    if (!this.client) throw new Error('FeishuPlugin not initialized')

    const eventDispatcher = new lark.EventDispatcher({}).register({
      'im.message.receive_v1': async (data: any) => {
        const eventId = data.event_id ?? data.event?.message?.message_id
        if (!eventId || this.dedup.isDuplicate(eventId)) return

        const msg = data.event?.message
        if (!msg || msg.message_type !== 'text') return

        const openId = data.event?.sender?.sender_id?.open_id
        const content = JSON.parse(msg.content)?.text ?? ''

        if (openId && content && this.messageHandler) {
          this.messageHandler({
            channelName: 'feishu',
            channelUserId: openId,
            text: content.trim(),
            messageId: msg.message_id,
            isSlashCommand: content.trim().startsWith('/'),
            metadata: { chatId: msg.chat_id }
          })
        }
      }
    })

    this.wsClient = new lark.WSClient({
      appId: (this.client as any).appId,
      appSecret: (this.client as any).appSecret,
      eventDispatcher
    })
    await this.wsClient.start()
    this.status = 'running'
    log.info('Feishu WebSocket connected')
  }

  async sendMessage(channelUserId: string, content: OutgoingMessage): Promise<void> {
    if (!this.client) return

    const msgType = content.type === 'card' ? 'interactive' : 'text'
    const formattedContent = content.type === 'card'
      ? content.content
      : JSON.stringify({ text: content.content })

    try {
      if (content.replyToMessageId) {
        await this.client.im.message.reply({
          path: { message_id: content.replyToMessageId },
          data: { content: formattedContent, msg_type: msgType }
        })
      } else {
        await this.client.im.message.create({
          data: {
            receive_id: channelUserId,
            content: formattedContent,
            msg_type: msgType
          },
          params: { receive_id_type: 'open_id' }
        })
      }
    } catch (err) {
      log.error({ err, channelUserId }, 'Failed to send Feishu message')
    }
  }

  /** 更新已发送的消息（用于进度卡片更新） */
  async updateMessage(messageId: string, content: OutgoingMessage): Promise<void> {
    if (!this.client) return
    try {
      await this.client.im.message.patch({
        path: { message_id: messageId },
        data: { content: content.content }
      })
    } catch (err) {
      log.warn({ err, messageId }, 'Failed to update Feishu message')
    }
  }

  async stop(): Promise<void> {
    this.dedup.dispose()
    this.status = 'stopped'
    log.info('Feishu plugin stopped')
  }

  getStatus(): ChannelPluginStatus {
    return this.status
  }
}
```

- [ ] **Step 4: 写飞书插件测试（mock SDK）**

- [ ] **Step 5: 运行测试**

```bash
npx vitest run tests/unit/channel/feishu.test.ts
```

- [ ] **Step 6: Commit**

```bash
git add -A
git commit -m "feat: feishu channel plugin - progress cards, slash commands, message updates"
```

---

### Task 5.3: （指南）新增渠道只需 3 步

后续扩展 Telegram / 钉钉 / WebUI 时：

1. 创建 `src/main/channel/plugins/<name>/<Name>Plugin.ts`，实现 `ChannelPlugin` 接口
2. 在 `bootstrap.ts` 中 `channelManager.registerPlugin(new XxxPlugin())`
3. 在 Dashboard 设置页添加对应渠道的配置表单

**无需修改 ChannelManager、SessionManager 或 Agent 层的任何代码。**

---

### MVP 里程碑检查 ✅

完成 Phase 1-5 后，系统具备：

- [x] SQLite 数据库 + FTS5 全文检索
- [x] Claude 网关 + 阿里 CodePlan 双 LLM 后端
- [x] IntentClassifier 快速通道 + 单 Agent 执行
- [x] 短期 + 长期记忆系统，自动总结
- [x] 飞书 Bot 接入（进度卡片 + slash 命令 + 超时处理）
- [x] 可扩展的 Channel 插件架构

**用户可以通过飞书和 AI Agent 对话，Agent 执行后自动总结写入记忆。**
