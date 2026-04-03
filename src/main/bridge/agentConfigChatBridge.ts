/**
 * IPC Bridge for Agent Config Chat Assistant
 */

import { ipcMain, BrowserWindow } from 'electron'
import { IPC } from '../../shared/ipcChannels'
import type { AgentConfigAssistant, ConfigSession } from '../agent/AgentConfigAssistant'
import { createChildLogger } from '../logger'

const log = createChildLogger('agent-config-chat-bridge')

export interface AgentConfigChatBridgeDeps {
  assistant: AgentConfigAssistant
}

export function registerAgentConfigChatBridge(deps: AgentConfigChatBridgeDeps): void {
  const { assistant } = deps

  // 创建配置会话
  ipcMain.handle(
    IPC.AGENT_CONFIG_CHAT_SESSION_CREATE,
    async (_e, userId: string, workspaceId: string, editingAgentId?: string): Promise<{ sessionId: string; welcomeMessage: string }> => {
      try {
        const session = assistant.createSession(userId, workspaceId, editingAgentId)

        // 生成欢迎消息
        const welcomeMessage = editingAgentId
          ? '你好！我是 Agent 配置助手。让我帮你修改 Agent 的配置。'
          : '你好！我是 Agent 配置助手。\n\n我可以帮你创建一个新的 AI Agent。请告诉我：\n\n1. 这个 Agent 的主要职责是什么？\n2. 它需要完成什么样的任务？\n\n让我们开始吧！'

        // 将欢迎消息添加到会话历史
        session.conversationHistory.push({ role: 'assistant', content: welcomeMessage })

        return {
          sessionId: session.sessionId,
          welcomeMessage
        }
      } catch (err: any) {
        log.error({ err }, 'Failed to create config session')
        throw err
      }
    }
  )

  // 发送消息
  ipcMain.handle(
    IPC.AGENT_CONFIG_CHAT_SEND,
    async (event, sessionId: string, message: string): Promise<string> => {
      try {
        const win = BrowserWindow.fromWebContents(event.sender)
        if (!win) {
          throw new Error('Window not found')
        }

        log.info({ sessionId, messageLen: message.length }, 'Processing config chat message')

        // 处理消息
        const response = await assistant.handleMessage(sessionId, message)

        // 发送响应事件（可选：用于实时流式更新）
        win.webContents.send(IPC.EVENT_CONFIG_CHAT_MESSAGE, {
          sessionId,
          role: 'assistant',
          content: response
        })

        return response
      } catch (err: any) {
        log.error({ err, sessionId }, 'Failed to process config chat message')
        throw err
      }
    }
  )

  // 删除会话
  ipcMain.handle(
    IPC.AGENT_CONFIG_CHAT_SESSION_DELETE,
    async (_e, sessionId: string): Promise<void> => {
      try {
        assistant.deleteSession(sessionId)
        log.info({ sessionId }, 'Config session deleted')
      } catch (err: any) {
        log.error({ err, sessionId }, 'Failed to delete config session')
        throw err
      }
    }
  )

  // 定期清理过期会话
  setInterval(() => {
    assistant.cleanupSessions()
  }, 600000) // 每 10 分钟清理一次
}
