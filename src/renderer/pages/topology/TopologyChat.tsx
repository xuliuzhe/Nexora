import { useState, useEffect, useRef } from 'react'
import { Spin } from '@arco-design/web-react'
import { IconLoading } from '@arco-design/web-react/icon'
import { useChat } from '../../hooks/useChat'
import { MessageBubble } from '../chat/MessageBubble'
import { ChatInput } from '../chat/ChatInput'
import { IPC } from '../../../shared/ipcChannels'
import type { ChatRoom } from '../../../main/chat/types'

interface TopologyChatProps {
  agentName: string
  agentDisplayName: string
  userId: string
  workspaceId: string
}

export function TopologyChat({ agentName, agentDisplayName, userId, workspaceId }: TopologyChatProps) {
  const [roomId, setRoomId] = useState<string | undefined>(undefined)
  const [roomLoading, setRoomLoading] = useState(true)
  const listRef = useRef<HTMLDivElement>(null)

  // Get or create the agent-specific chat room
  useEffect(() => {
    let cancelled = false
    setRoomLoading(true)

    window.electronAPI
      .invoke(IPC.CHAT_ROOM_AGENT, [userId, workspaceId, agentName, `与 ${agentDisplayName} 对话`])
      .then((room) => {
        if (!cancelled) {
          setRoomId((room as ChatRoom).id)
          setRoomLoading(false)
        }
      })
      .catch(() => {
        if (!cancelled) setRoomLoading(false)
      })

    return () => { cancelled = true }
  }, [userId, workspaceId, agentName, agentDisplayName])

  const { messages, isProcessing, status, sendMessage, cancelExecution } = useChat(roomId)

  // Auto-scroll on new messages
  useEffect(() => {
    if (listRef.current) {
      listRef.current.scrollTop = listRef.current.scrollHeight
    }
  }, [messages.length, status])

  if (roomLoading) {
    return (
      <div className="topo-chat">
        <div className="topo-chat-loading">
          <Spin indicator={<IconLoading />} />
        </div>
      </div>
    )
  }

  return (
    <div className="topo-chat">
      {/* Message list */}
      <div className="topo-chat-messages" ref={listRef}>
        {messages.length === 0 && (
          <div className="topo-chat-empty">
            向 {agentDisplayName} 发送消息开始对话
          </div>
        )}
        {messages.map(msg => (
          <MessageBubble key={msg.id} message={msg} />
        ))}
        {status && (status.status === 'thinking' || status.status === 'executing') && (
          <div className="topo-chat-status">
            <IconLoading spin style={{ marginRight: 6 }} />
            {status.status === 'thinking' ? '思考中...' : '执行中...'}
          </div>
        )}
      </div>

      {/* Input */}
      <ChatInput
        onSend={(text) => sendMessage(text, userId, workspaceId)}
        onCancel={cancelExecution}
        isProcessing={isProcessing}
      />
    </div>
  )
}
