import type { createChatRepo } from '../database/repositories/chatRepo'
import type { ChatEventEmitter } from './ChatEventEmitter'
import type { ChatRoom, ChatMessage } from './types'
import type { DirectorAgent } from '../agent/DirectorAgent'
import type { AgentContext, ToolProgressEvent } from '../agent/types'
import { createChildLogger } from '../logger'

const log = createChildLogger('chat-service')

type CoordinatorFactory = (userId: string) => DirectorAgent
type ChatRepo = ReturnType<typeof createChatRepo>

export class ChatService {
  private coordinators = new Map<string, DirectorAgent>()
  private activeAborts = new Map<string, AbortController>()

  constructor(
    private repo: ChatRepo,
    private coordinatorFactory: CoordinatorFactory,
    private emitter: ChatEventEmitter
  ) {}

  createRoom(userId: string, workspaceId: string, title?: string): ChatRoom {
    return this.repo.createRoom(userId, workspaceId, title)
  }

  getRooms(userId: string, workspaceId: string): ChatRoom[] {
    return this.repo.getRooms(userId, workspaceId)
  }

  getHistory(roomId: string, limit = 50, before?: number): ChatMessage[] {
    return this.repo.getMessages(roomId, limit, before)
  }

  deleteRoom(roomId: string): void {
    this.repo.deleteRoom(roomId)
  }

  async sendMessage(roomId: string, text: string, userId: string, workspaceId: string): Promise<void> {
    log.info({ roomId, userId, textLen: text.length }, 'sendMessage start')

    // TODO: Agent 直接对话路由
    // const room = chatRepo.getRoomById(roomId)
    // if (room?.agent_id) {
    //   // 直接调用对应 Agent，跳过 Director
    //   return this.executeDirectAgent(room.agent_id, text, userId, workspaceId, roomId)
    // }

    // 1. Save and emit user message
    const userMsg = this.repo.addMessage({
      roomId, role: 'user', contentType: 'text', content: { text }
    })
    log.info({ msgId: userMsg.id }, 'User message saved, emitting')
    this.emitter.emitMessage(userMsg)

    // 2. Emit thinking status
    this.emitter.emitStatus(roomId, { status: 'thinking' })

    // 3. Get or create coordinator
    const coordinator = this.getCoordinator(userId)
    log.info('Coordinator obtained, calling handleMessage')

    // 4. Set up abort controller
    const abortController = new AbortController()
    this.activeAborts.set(roomId, abortController)

    try {
      // 5. Build context with tool progress callback
      const context: AgentContext = {
        userId,
        workspaceId,
        conversationId: roomId,
        llmClient: undefined as any, // Coordinator uses its own clients
        memories: [],
        abortSignal: abortController.signal,
        onProgress: (event: ToolProgressEvent) => {
          this.handleToolProgress(roomId, event)
        }
      }

      // 6. Execute
      this.emitter.emitStatus(roomId, { status: 'executing' })
      log.info({ roomId }, 'Calling coordinator.handleMessage')
      const response = await coordinator.handleMessage(text, context)
      log.info({ roomId, responseLen: response.length }, 'Got response from coordinator')

      // 7. Save and emit agent response
      const agentMsg = this.repo.addMessage({
        roomId, role: 'agent', contentType: 'text',
        agentName: 'coordinator',
        content: { text: response }
      })
      this.emitter.emitMessage(agentMsg)
      this.emitter.emitStatus(roomId, { status: 'completed' })
    } catch (err: any) {
      if (err.name === 'AbortError') {
        this.emitter.emitStatus(roomId, { status: 'completed', detail: 'Cancelled' })
      } else {
        log.error({ err, roomId }, 'Chat message failed')
        const errorMsg = this.repo.addMessage({
          roomId, role: 'system', contentType: 'text',
          content: { text: `错误: ${err.message}` }
        })
        this.emitter.emitMessage(errorMsg)
        this.emitter.emitStatus(roomId, { status: 'failed', detail: err.message })
      }
    } finally {
      this.activeAborts.delete(roomId)
    }
  }

  cancelExecution(roomId: string): void {
    const controller = this.activeAborts.get(roomId)
    if (controller) {
      controller.abort()
    }
  }

  private getCoordinator(userId: string): DirectorAgent {
    let coordinator = this.coordinators.get(userId)
    if (!coordinator) {
      coordinator = this.coordinatorFactory(userId)
      this.coordinators.set(userId, coordinator)
    }
    return coordinator
  }

  private handleToolProgress(roomId: string, event: ToolProgressEvent): void {
    if (event.status === 'calling') {
      const msg = this.repo.addMessage({
        roomId, role: 'agent', agentName: event.agentName,
        contentType: 'tool_call',
        content: { toolName: event.toolName, args: event.toolArgs }
      })
      this.emitter.emitMessage(msg)
    } else if (event.status === 'executed' || event.status === 'error') {
      const msg = this.repo.addMessage({
        roomId, role: 'system',
        contentType: 'tool_result',
        content: {
          toolName: event.toolName,
          result: event.result ?? event.error ?? '',
          success: event.status === 'executed'
        }
      })
      this.emitter.emitMessage(msg)
    }
  }

  dispose(): void {
    for (const controller of this.activeAborts.values()) {
      controller.abort()
    }
    this.activeAborts.clear()
    for (const coordinator of this.coordinators.values()) {
      coordinator.dispose()
    }
    this.coordinators.clear()
  }
}
