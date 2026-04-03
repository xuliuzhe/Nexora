import { useState, useEffect, useRef } from 'react'
import { Button, Input, Spin, Card, Typography, Space, Tag } from '@arco-design/web-react'
import { IconSend, IconRobot } from '@arco-design/web-react/icon'
import { useParams, useNavigate } from 'react-router'
import { useIpc } from '../../hooks'
import { IPC } from '../../../shared/ipcChannels'

const { Title, Paragraph } = Typography

interface Message {
  role: 'user' | 'assistant'
  content: string
  timestamp: number
}

export default function AgentConfigChatPage() {
  const { agentId } = useParams<{ agentId?: string }>()
  const navigate = useNavigate()

  const [userId, setUserId] = useState<string>()
  const [workspaceId, setWorkspaceId] = useState<string>()
  const [sessionId, setSessionId] = useState<string>()
  const [messages, setMessages] = useState<Message[]>([])
  const [inputValue, setInputValue] = useState('')
  const [isLoading, setIsLoading] = useState(false)
  const [isSending, setIsSending] = useState(false)
  const messagesEndRef = useRef<HTMLDivElement>(null)

  const { data: users } = useIpc<any[]>(IPC.USER_LIST)
  const { data: workspaces } = useIpc<any[]>(
    userId ? IPC.WORKSPACE_LIST : (null as any),
    userId
  )

  // Auto-select first user and workspace
  useEffect(() => {
    if (users && users.length > 0 && !userId) {
      setUserId(users[0].id)
    }
  }, [users, userId])

  useEffect(() => {
    if (workspaces && workspaces.length > 0 && !workspaceId) {
      const defaultWs = workspaces.find((ws: any) => ws.is_default) ?? workspaces[0]
      setWorkspaceId(defaultWs.id)
    }
  }, [workspaces, workspaceId])

  // Initialize session when user and workspace are ready
  useEffect(() => {
    if (!userId || !workspaceId || sessionId) return

    const initSession = async () => {
      setIsLoading(true)
      try {
        const result = await window.electronAPI.invoke(
          IPC.AGENT_CONFIG_CHAT_SESSION_CREATE,
          userId,
          workspaceId,
          agentId // 如果有 agentId 则是编辑模式
        )
        setSessionId(result.sessionId)
        setMessages([{
          role: 'assistant',
          content: result.welcomeMessage,
          timestamp: Date.now()
        }])
      } catch (err: any) {
        console.error('Failed to create session:', err)
      } finally {
        setIsLoading(false)
      }
    }

    initSession()
  }, [userId, workspaceId, agentId, sessionId])

  // Auto-scroll to bottom
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages])

  // Listen for assistant messages (optional: for streaming updates)
  useEffect(() => {
    if (!sessionId) return

    const handleMessage = (_event: any, data: any) => {
      if (data.sessionId === sessionId && data.role === 'assistant') {
        // Real-time streaming update (optional)
        // For now we rely on the sync response from AGENT_CONFIG_CHAT_SEND
      }
    }

    window.electronAPI.on(IPC.EVENT_CONFIG_CHAT_MESSAGE, handleMessage)
    return () => {
      window.electronAPI.off(IPC.EVENT_CONFIG_CHAT_MESSAGE, handleMessage)
    }
  }, [sessionId])

  const handleSend = async () => {
    if (!inputValue.trim() || !sessionId || isSending) return

    const userMessage: Message = {
      role: 'user',
      content: inputValue.trim(),
      timestamp: Date.now()
    }

    setMessages(prev => [...prev, userMessage])
    setInputValue('')
    setIsSending(true)

    try {
      const response = await window.electronAPI.invoke(
        IPC.AGENT_CONFIG_CHAT_SEND,
        sessionId,
        userMessage.content
      )

      const assistantMessage: Message = {
        role: 'assistant',
        content: response,
        timestamp: Date.now()
      }

      setMessages(prev => [...prev, assistantMessage])

      // 检查是否配置完成
      if (response.includes('配置已保存成功')) {
        setTimeout(() => {
          navigate('/agents')
        }, 2000)
      }
    } catch (err: any) {
      console.error('Failed to send message:', err)
      const errorMessage: Message = {
        role: 'assistant',
        content: `发送失败：${err.message}`,
        timestamp: Date.now()
      }
      setMessages(prev => [...prev, errorMessage])
    } finally {
      setIsSending(false)
    }
  }

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault()
      handleSend()
    }
  }

  if (isLoading) {
    return (
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', height: '100vh' }}>
        <Spin size={32} />
      </div>
    )
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: 'calc(100vh - 60px)', backgroundColor: 'var(--color-fill-1)' }}>
      {/* Header */}
      <div style={{
        padding: '16px 24px',
        borderBottom: '1px solid var(--color-border)',
        backgroundColor: 'var(--color-bg-2)'
      }}>
        <Space>
          <IconRobot style={{ fontSize: 24, color: 'rgb(var(--primary-6))' }} />
          <Title heading={5} style={{ margin: 0 }}>
            {agentId ? 'AI 配置助手 - 编辑模式' : 'AI 配置助手 - 创建 Agent'}
          </Title>
        </Space>
        <Paragraph style={{ margin: '8px 0 0 0', fontSize: 13, color: 'var(--color-text-3)' }}>
          通过对话的方式，让 AI 帮助你配置 Agent
        </Paragraph>
      </div>

      {/* Messages area */}
      <div style={{
        flex: 1,
        overflowY: 'auto',
        padding: '24px',
        display: 'flex',
        flexDirection: 'column',
        gap: '16px'
      }}>
        {messages.map((msg, idx) => (
          <div
            key={idx}
            style={{
              display: 'flex',
              justifyContent: msg.role === 'user' ? 'flex-end' : 'flex-start'
            }}
          >
            <Card
              style={{
                maxWidth: '70%',
                backgroundColor: msg.role === 'user' ? 'rgb(var(--primary-6))' : 'var(--color-bg-2)',
                color: msg.role === 'user' ? 'white' : 'var(--color-text-1)',
                border: msg.role === 'assistant' ? '1px solid var(--color-border)' : 'none'
              }}
              bordered={false}
            >
              {msg.role === 'assistant' && (
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8 }}>
                  <IconRobot style={{ fontSize: 18, color: 'rgb(var(--primary-6))' }} />
                  <Tag color="arcoblue" size="small">AI 助手</Tag>
                </div>
              )}
              <div style={{ whiteSpace: 'pre-wrap', wordBreak: 'break-word', lineHeight: 1.6 }}>
                {msg.content}
              </div>
            </Card>
          </div>
        ))}
        {isSending && (
          <div style={{ display: 'flex', justifyContent: 'flex-start' }}>
            <Card
              style={{
                maxWidth: '70%',
                backgroundColor: 'var(--color-bg-2)',
                border: '1px solid var(--color-border)'
              }}
              bordered={false}
            >
              <Space>
                <Spin size={16} />
                <span style={{ color: 'var(--color-text-3)' }}>AI 正在思考...</span>
              </Space>
            </Card>
          </div>
        )}
        <div ref={messagesEndRef} />
      </div>

      {/* Input area */}
      <div style={{
        padding: '16px 24px',
        borderTop: '1px solid var(--color-border)',
        backgroundColor: 'var(--color-bg-2)'
      }}>
        <div style={{ display: 'flex', gap: 12, maxWidth: 1200, margin: '0 auto' }}>
          <Input.TextArea
            value={inputValue}
            onChange={setInputValue}
            onKeyDown={handleKeyDown}
            placeholder="输入你的需求或回复... (Enter 发送, Shift+Enter 换行)"
            autoSize={{ minRows: 1, maxRows: 5 }}
            disabled={isSending || !sessionId}
            style={{ flex: 1 }}
          />
          <Button
            type="primary"
            icon={<IconSend />}
            onClick={handleSend}
            loading={isSending}
            disabled={!inputValue.trim() || !sessionId}
            style={{ height: '100%' }}
          >
            发送
          </Button>
        </div>
      </div>
    </div>
  )
}
