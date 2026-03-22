import { emitToRenderer } from '../bridge/eventEmitter'
import { IPC } from '../../shared/ipcChannels'
import type { ChatMessage, ChatEvent, StatusContent } from './types'

export class ChatEventEmitter {
  emitMessage(msg: ChatMessage): void {
    const event: ChatEvent = { type: 'message', roomId: msg.roomId, data: msg }
    emitToRenderer(IPC.CHAT_EVENT, event)
  }

  emitStatus(roomId: string, status: StatusContent): void {
    const event: ChatEvent = { type: 'status', roomId, data: status }
    emitToRenderer(IPC.CHAT_EVENT, event)
  }
}
