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
        let content = ''
        try {
          content = JSON.parse(msg.content)?.text ?? ''
        } catch {
          return
        }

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
