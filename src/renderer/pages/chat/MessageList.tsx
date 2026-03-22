import { useRef, useEffect } from 'react'
import { Spin } from '@arco-design/web-react'
import type { ChatMessage, StatusContent } from '../../../main/chat/types'
import { MessageBubble } from './MessageBubble'

interface Props {
  messages: ChatMessage[]
  loading: boolean
  status: StatusContent | null
}

export function MessageList({ messages, loading, status }: Props) {
  const endRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages.length, status])

  if (loading) {
    return <div style={{ display: 'flex', justifyContent: 'center', padding: 32 }}><Spin /></div>
  }

  return (
    <div style={{ flex: 1, overflow: 'auto', padding: '24px 0', maxWidth: 860, margin: '0 auto', width: '100%' }}>
      {messages.length === 0 ? (
        <div style={{ textAlign: 'center', padding: 64, color: 'var(--color-text-3)' }}>
          发送消息开始对话
        </div>
      ) : (
        messages.map(msg => <MessageBubble key={msg.id} message={msg} />)
      )}
      {status && (status.status === 'thinking' || status.status === 'executing') && (
        <MessageBubble message={{
          id: '__status__',
          roomId: '',
          role: 'system',
          contentType: 'status',
          content: status,
          createdAt: Date.now()
        }} />
      )}
      <div ref={endRef} />
    </div>
  )
}
