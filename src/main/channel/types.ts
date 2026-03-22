export interface ChannelPlugin {
  readonly name: string
  initialize(config: Record<string, unknown>): Promise<void>
  start(): Promise<void>
  stop(): Promise<void>
  sendMessage(channelUserId: string, content: OutgoingMessage): Promise<void>
  updateMessage?(messageId: string, content: OutgoingMessage): Promise<void>
  onMessage(handler: (message: IncomingMessage) => void): void
  getStatus(): ChannelPluginStatus
}

export interface IncomingMessage {
  channelName: string
  channelUserId: string
  text: string
  messageId: string
  replyToken?: string
  isSlashCommand: boolean
  metadata: Record<string, unknown>
}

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
