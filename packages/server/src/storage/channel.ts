import { readdir, mkdir } from "node:fs/promises"
import { existsSync } from "node:fs"
import { join } from "node:path"
import type { Channel, ChannelFeishuConfig, Message, MessageAuthor, MessageType, ThreadSummary } from "@nexora/shared"
import { appendJsonl, readJsonl } from "./jsonl"

export interface CreateChannelInput {
  name: string
  type: "channel" | "dm"
  members: string[]
  dmAgent?: string
  projectDir?: string
  feishu?: ChannelFeishuConfig
}

export interface AddMessageInput {
  author: MessageAuthor
  content: string
  messageType?: MessageType
  mentions?: string[]
  threadId?: string
  metadata?: Message["metadata"]
}

export interface GetMainMessagesOpts {
  limit?: number
  before?: string // createdAt ISO 时间戳
}

type ChannelLine = Channel | Message | MessageUpdate

/** Marker for message update records in JSONL */
interface MessageUpdate {
  _update: string // messageId
  content?: string
  mentions?: string[]
  metadata?: Message["metadata"]
}

function isMessageUpdate(line: ChannelLine): line is MessageUpdate {
  return "_update" in line && typeof (line as MessageUpdate)._update === "string"
}

/** Apply updates to messages array */
function applyUpdates(messages: Message[], updates: Map<string, MessageUpdate>): Message[] {
  return messages.map((msg) => {
    const update = updates.get(msg.id)
    if (!update) return msg
    return {
      ...msg,
      content: update.content ?? msg.content,
      mentions: update.mentions ?? msg.mentions,
      metadata: update.metadata ? { ...msg.metadata, ...update.metadata } : msg.metadata,
    }
  })
}

/**
 * ChannelStore — 基于 JSONL 的 Channel + Message 存储。
 *
 * 文件格式：data/channels/{channelId}.jsonl
 *   第一行及后续 _meta:true 行 = Channel meta（更新时追加新行，get 返回最新）
 *   其余行 = Message
 */
export class ChannelStore {
  constructor(private readonly dir: string) {}

  async create(input: CreateChannelInput): Promise<Channel> {
    await mkdir(this.dir, { recursive: true })

    const id = crypto.randomUUID()
    const channel: Channel = {
      _meta: true,
      id,
      name: input.name,
      type: input.type,
      members: input.members,
      dmAgent: input.dmAgent,
      projectDir: input.projectDir,
      feishu: input.feishu,
      createdAt: new Date().toISOString(),
      archived: false,
    }

    await appendJsonl(this.filePath(id), channel)
    return channel
  }

  async get(channelId: string): Promise<Channel | null> {
    const lines = await readJsonl<ChannelLine>(this.filePath(channelId))
    // 返回最后一条 _meta 行（即最新的 meta）
    let latest: Channel | null = null
    for (const line of lines) {
      if ((line as Channel)._meta === true) {
        latest = line as Channel
      }
    }
    return latest
  }

  async list(): Promise<Channel[]> {
    try {
      const entries = await readdir(this.dir)
      const jsonlFiles = entries.filter((f) => f.endsWith(".jsonl")).sort()
      const channels: Channel[] = []

      for (const file of jsonlFiles) {
        const lines = await readJsonl<ChannelLine>(join(this.dir, file))
        let latest: Channel | null = null
        for (const line of lines) {
          if ((line as Channel)._meta === true) {
            latest = line as Channel
          }
        }
        if (latest !== null) {
          channels.push(latest)
        }
      }

      // 过滤已归档的频道
      const activeChannels = channels.filter((c) => !c.archived)

      activeChannels.sort(
        (a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime(),
      )
      return activeChannels
    } catch (err: unknown) {
      if (err instanceof Error && (err as NodeJS.ErrnoException).code === "ENOENT") {
        return []
      }
      throw err
    }
  }

  async addMessage(channelId: string, input: AddMessageInput): Promise<Message> {
    const fp = this.filePath(channelId)
    if (!existsSync(fp)) {
      throw new Error(`Channel ${channelId} not found`)
    }

    const message: Message = {
      id: crypto.randomUUID(),
      channelId,
      threadId: input.threadId,
      author: input.author,
      content: input.content,
      messageType: input.messageType ?? "text",
      mentions: input.mentions ?? [],
      metadata: input.metadata,
      createdAt: new Date().toISOString(),
    }

    await appendJsonl(fp, message)
    return message
  }

  async updateMessage(
    channelId: string,
    messageId: string,
    updates: { content?: string; mentions?: string[]; metadata?: Message["metadata"] },
  ): Promise<void> {
    const fp = this.filePath(channelId)
    if (!existsSync(fp)) {
      throw new Error(`Channel ${channelId} not found`)
    }

    const updateRecord: MessageUpdate = {
      _update: messageId,
      ...updates,
    }

    await appendJsonl(fp, updateRecord)
  }

  async getMainMessages(channelId: string, opts?: GetMainMessagesOpts): Promise<Message[]> {
    const lines = await readJsonl<ChannelLine>(this.filePath(channelId))

    // Collect updates
    const updates = new Map<string, MessageUpdate>()
    for (const line of lines) {
      if (isMessageUpdate(line)) {
        updates.set(line._update, line)
      }
    }

    let messages = lines.filter(
      (l): l is Message =>
        (l as Channel)._meta !== true && !isMessageUpdate(l) && !(l as Message).threadId,
    )

    // Apply updates
    if (updates.size > 0) {
      messages = applyUpdates(messages, updates)
    }

    if (opts?.before) {
      messages = messages.filter((m) => m.createdAt < opts.before!)
    }
    if (opts?.limit !== undefined) {
      messages = messages.slice(-opts.limit)
    }
    return messages
  }

  async getThreadMessages(channelId: string, threadId: string): Promise<Message[]> {
    const lines = await readJsonl<ChannelLine>(this.filePath(channelId))

    // Collect updates
    const updates = new Map<string, MessageUpdate>()
    for (const line of lines) {
      if (isMessageUpdate(line)) {
        updates.set(line._update, line)
      }
    }

    let messages = lines.filter(
      (l): l is Message =>
        (l as Channel)._meta !== true && !isMessageUpdate(l) && (l as Message).threadId === threadId,
    )

    // Apply updates
    if (updates.size > 0) {
      messages = applyUpdates(messages, updates)
    }

    return messages
  }

  async addMember(channelId: string, agentName: string): Promise<void> {
    const current = await this.get(channelId)
    if (!current) throw new Error(`Channel ${channelId} not found`)
    if (current.members.includes(agentName)) return

    const updated: Channel = {
      ...current,
      members: [...current.members, agentName],
    }
    await appendJsonl(this.filePath(channelId), updated)
  }

  async removeMember(channelId: string, agentName: string): Promise<void> {
    const current = await this.get(channelId)
    if (!current) throw new Error(`Channel ${channelId} not found`)

    const updated: Channel = {
      ...current,
      members: current.members.filter((m) => m !== agentName),
    }
    await appendJsonl(this.filePath(channelId), updated)
  }

  async update(channelId: string, patch: Partial<Omit<Channel, "_meta" | "id" | "createdAt">>): Promise<Channel> {
    const current = await this.get(channelId)
    if (!current) throw new Error(`Channel ${channelId} not found`)

    const updated: Channel = { ...current, ...patch, _meta: true, id: current.id }
    await appendJsonl(this.filePath(channelId), updated)
    return updated
  }

  async getThreadSummaries(channelId: string): Promise<ThreadSummary[]> {
    const channel = await this.get(channelId)
    if (!channel) return []

    const lines = await readJsonl<ChannelLine>(this.filePath(channelId))
    const messages = lines.filter((l): l is Message => (l as Channel)._meta !== true)

    // 找出所有有 threadId 的消息,按 threadId 分组
    const threadMap = new Map<string, Message[]>()
    for (const msg of messages) {
      if (msg.threadId) {
        const existing = threadMap.get(msg.threadId) ?? []
        existing.push(msg)
        threadMap.set(msg.threadId, existing)
      }
    }

    // 为每个 thread 创建 summary
    const summaries: ThreadSummary[] = []
    for (const [parentId, replies] of threadMap.entries()) {
      const parentMsg = messages.find((m) => m.id === parentId)
      if (!parentMsg || replies.length === 0) continue

      const lastReply = replies.reduce((latest, msg) =>
        msg.createdAt > latest.createdAt ? msg : latest,
      )

      summaries.push({
        parentMessage: {
          id: parentMsg.id,
          content: parentMsg.content.slice(0, 100),
          sender: {
            type: parentMsg.author.type === "user" ? "user" : "agent",
            name: parentMsg.author.displayName ?? parentMsg.author.name,
          },
          createdAt: parentMsg.createdAt,
        },
        channelId,
        channelName: channel.name,
        replyCount: replies.length,
        lastReplyAt: lastReply.createdAt,
      })
    }

    return summaries
  }

  private filePath(id: string): string {
    return join(this.dir, `${id}.jsonl`)
  }
}
