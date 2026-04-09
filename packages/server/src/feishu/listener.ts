import { spawn, type ChildProcess } from "node:child_process"
import { createInterface } from "node:readline"
import type { ChannelStore } from "../storage/channel.js"
import type { ChannelService } from "../services/channelService.js"

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

interface FeishuMessage {
  type: string
  message_id: string
  chat_id: string
  chat_type: string
  message_type: string
  content: string
  sender_id: string
  create_time: string
  mentions?: Array<{ id: string; name: string }> // @提及的人
}

// ---------------------------------------------------------------------------
// FeishuListener - 管理 lark-cli event +subscribe 进程
// ---------------------------------------------------------------------------

export class FeishuListener {
  private process: ChildProcess | null = null
  private chatToChannel = new Map<string, string>() // chatId → channelId
  private restarting = false

  constructor(
    private readonly channelStore: ChannelStore,
    private readonly channelService: ChannelService,
  ) {}

  /**
   * 启动监听器
   */
  async start(): Promise<void> {
    const channels = await this.channelStore.list()

    // 收集所有绑定了飞书的 Channel
    this.chatToChannel.clear()
    for (const ch of channels) {
      if (ch.feishu?.chatId) {
        this.chatToChannel.set(ch.feishu.chatId, ch.id)
      }
    }

    if (this.chatToChannel.size === 0) {
      console.log(`[feishu-listener] No channels bound to Feishu, skipping`)
      return
    }

    this.startProcess()
    console.log(`[feishu-listener] Started, watching ${this.chatToChannel.size} chat(s)`)
  }

  /**
   * 启动 lark-cli 进程
   */
  private startProcess(): void {
    if (this.process) {
      console.log(`[feishu-listener] Process already running`)
      return
    }

    console.log(`[feishu-listener] Starting lark-cli event +subscribe`)

    // 启动 lark-cli 进程
    const proc = spawn('lark-cli', [
      'event', '+subscribe',
      '--event-types', 'im.message.receive_v1',
      '--compact',
      '--quiet',
      '--force',
    ], {
      stdio: ['ignore', 'pipe', 'pipe'],
    })

    this.process = proc

    // 处理 stdout（NDJSON 格式）
    const rl = createInterface({ input: proc.stdout! })
    rl.on('line', (line) => this.handleLine(line))

    // 处理 stderr
    proc.stderr?.on('data', (data) => {
      const msg = data.toString().trim()
      if (msg) {
        console.error(`[feishu-listener] stderr:`, msg)
      }
    })

    // 进程退出时重启
    proc.on('exit', (code) => {
      console.log(`[feishu-listener] Process exited with code ${code}`)
      this.process = null

      // 5 秒后重启（如果还有绑定的 Channel）
      if (!this.restarting && this.chatToChannel.size > 0) {
        this.restarting = true
        setTimeout(() => {
          this.restarting = false
          if (!this.process && this.chatToChannel.size > 0) {
            console.log(`[feishu-listener] Restarting...`)
            this.startProcess()
          }
        }, 5000)
      }
    })

    proc.on('error', (err) => {
      console.error(`[feishu-listener] Process error:`, err)
      this.process = null
    })
  }

  /**
   * 处理一行 NDJSON
   */
  private async handleLine(line: string): Promise<void> {
    if (!line.trim()) return

    try {
      const msg = JSON.parse(line) as FeishuMessage

      // 只处理消息事件
      if (msg.type !== 'im.message.receive_v1') return

      // 找到对应的 Channel
      const channelId = this.chatToChannel.get(msg.chat_id)
      if (!channelId) {
        // 不是绑定的群，忽略
        return
      }

      // 只处理文本消息
      if (msg.message_type !== 'text') {
        console.log(`[feishu-listener] Skipping non-text message: ${msg.message_type}`)
        return
      }

      const content = msg.content
      if (!content?.trim()) return

      // 检查是否 @了机器人（群聊中需要 @机器人才触发）
      // 私聊 (p2p) 不需要 @
      if (msg.chat_type !== 'p2p') {
        // 检查 content 中是否包含 @机器人 的标记
        // 飞书消息中 @ 通常是 @_user_xxx 或 content 中包含 @机器人名
        // compact 格式下 mentions 字段可能包含被 @ 的人
        const hasBotMention = this.checkBotMention(content, msg.mentions)
        if (!hasBotMention) {
          // 没有 @机器人，忽略
          return
        }
      }

      // 剥离飞书 @mention 标记（保留纯文本，允许用户用 @agentName 纯文本路由）
      const cleanContent = this.stripFeishuMentions(content, msg.mentions)

      console.log(`[feishu-listener] Message from Feishu: chatId=${msg.chat_id}, channelId=${channelId}`)
      console.log(`[feishu-listener] Content: ${cleanContent.slice(0, 100)}${cleanContent.length > 100 ? '...' : ''}`)

      // 创建消息并触发 Agent
      await this.channelService.handleMessage(channelId, cleanContent)
    } catch (err) {
      console.error(`[feishu-listener] Failed to handle message:`, err)
    }
  }

  /**
   * 检查是否 @了机器人
   * 飞书的 @ 标记在 content 中通常是 @_user_xxx 格式
   * 或者 mentions 数组中会包含被 @ 的用户
   */
  private checkBotMention(content: string, mentions?: Array<{ id: string; name: string }>): boolean {
    // 方法1：检查 mentions 数组（如果有的话）
    // bot 的 id 通常以 "ou_" 开头（open user id）或者是 app 的 id
    if (mentions && mentions.length > 0) {
      // 有 @ 任何人就认为是在和机器人对话
      // 因为用户 @ 机器人时，mentions 会包含机器人
      return true
    }

    // 方法2：检查 content 中是否包含 @ 标记
    // 飞书消息中 @ 某人后，content 会包含 @xxx 或 @_user_xxx
    if (content.includes('@')) {
      return true
    }

    return false
  }

  /**
   * 剥离飞书 @mention 标记（@Name）
   * 飞书 mentions 数组中的用户都是飞书用户/机器人，不是 Nexora agent
   * 剥离后，用户用纯文本 @agentName 仍可路由到 Nexora agent
   */
  private stripFeishuMentions(content: string, mentions?: Array<{ id: string; name: string }>): string {
    if (!mentions || mentions.length === 0) return content
    let result = content
    for (const mention of mentions) {
      // 简单字符串替换，避免正则特殊字符问题
      result = result.split(`@${mention.name}`).join('')
    }
    return result.trim()
  }

  /**
   * 刷新监听器（Channel 配置变更后调用）
   */
  async refresh(): Promise<void> {
    this.stop()
    await this.start()
  }

  /**
   * 停止监听器
   */
  stop(): void {
    if (this.process) {
      console.log(`[feishu-listener] Stopping process`)
      this.process.kill()
      this.process = null
    }
    this.chatToChannel.clear()
  }

  /**
   * 添加新的 Channel 绑定
   */
  addChannelBinding(chatId: string, channelId: string): void {
    this.chatToChannel.set(chatId, channelId)
    console.log(`[feishu-listener] Added binding: chatId=${chatId} → channelId=${channelId}`)

    // 如果进程没启动，启动它
    if (!this.process) {
      this.startProcess()
    }
  }

  /**
   * 移除 Channel 绑定
   */
  removeChannelBinding(chatId: string): void {
    this.chatToChannel.delete(chatId)
    console.log(`[feishu-listener] Removed binding: chatId=${chatId}`)

    // 如果没有任何绑定了，停止进程
    if (this.chatToChannel.size === 0 && this.process) {
      console.log(`[feishu-listener] No more bindings, stopping`)
      this.process.kill()
      this.process = null
    }
  }
}
