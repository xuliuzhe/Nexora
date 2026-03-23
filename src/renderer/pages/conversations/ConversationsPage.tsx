import { Card, Tag, Typography, Empty } from '@arco-design/web-react'
import { useIpc } from '../../hooks'
import { IPC } from '../../../shared/ipcChannels'
import { LoadingState, EmptyState } from '../../components'
import { useState } from 'react'

export default function ConversationsPage() {
  const [selectedUserId, setSelectedUserId] = useState<string | undefined>()
  const [selectedWorkspaceId, setSelectedWorkspaceId] = useState<string | undefined>()
  const [selectedConvId, setSelectedConvId] = useState<string | undefined>()
  const { data: users } = useIpc<any[]>(IPC.USER_LIST)
  const { data: workspaces } = useIpc<any[]>(
    selectedUserId ? IPC.WORKSPACE_LIST : (null as any),
    selectedUserId
  )
  const { data: conversations, loading } = useIpc<any[]>(
    selectedUserId && selectedWorkspaceId ? IPC.CONV_LIST : (null as any),
    selectedUserId && selectedWorkspaceId ? [selectedUserId, selectedWorkspaceId] : undefined
  )
  const { data: messages } = useIpc<any[]>(
    selectedConvId ? IPC.CONV_MESSAGES : (null as any),
    selectedConvId
  )

  return (
    <div>
      <h2 style={{ marginBottom: 16 }}>对话监控</h2>

      <div style={{ display: 'flex', gap: 16, height: 'calc(100vh - 180px)' }}>
        {/* Left: conversation list */}
        <div style={{ width: 400, overflow: 'auto' }}>
          <div style={{ marginBottom: 8 }}>
            <select onChange={e => {
              setSelectedUserId(e.target.value || undefined)
              setSelectedWorkspaceId(undefined)
              setSelectedConvId(undefined)
            }}
              style={{ width: '100%', padding: '6px 8px', borderRadius: 4, border: '1px solid var(--border-color)' }}>
              <option value="">全部用户</option>
              {(users || []).map((u: any) => (
                <option key={u.id} value={u.id}>{u.name}</option>
              ))}
            </select>
          </div>

          {selectedUserId && workspaces && workspaces.length > 0 && (
            <div style={{ marginBottom: 8 }}>
              <select onChange={e => {
                setSelectedWorkspaceId(e.target.value || undefined)
                setSelectedConvId(undefined)
              }}
                value={selectedWorkspaceId || ''}
                style={{ width: '100%', padding: '6px 8px', borderRadius: 4, border: '1px solid var(--border-color)' }}>
                <option value="">全部工作区</option>
                {workspaces.map((ws: any) => (
                  <option key={ws.id} value={ws.id}>
                    {ws.name}{ws.is_default ? ' (默认)' : ''}
                  </option>
                ))}
              </select>
            </div>
          )}

          {loading ? <LoadingState /> : (!conversations || conversations.length === 0) ? (
            <EmptyState description="暂无对话" />
          ) : (
            conversations.map((conv: any) => (
              <Card key={conv.id} hoverable
                style={{
                  marginBottom: 8, cursor: 'pointer',
                  border: selectedConvId === conv.id ? '1px solid var(--color-primary)' : undefined
                }}
                onClick={() => setSelectedConvId(conv.id)}>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <Typography.Text bold style={{ fontSize: 13 }}>{conv.title || '无标题'}</Typography.Text>
                  <Tag size="small" color={conv.status === 'active' ? 'green' : 'gray'}>{conv.status}</Tag>
                </div>
                <Typography.Text style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
                  {new Date(conv.created_at).toLocaleString()}
                </Typography.Text>
              </Card>
            ))
          )}
        </div>

        {/* Right: messages */}
        <div style={{ flex: 1, overflow: 'auto', background: 'var(--bg-1)', borderRadius: 8, padding: 16 }}>
          {!selectedConvId ? (
            <Empty description="选择一个对话查看消息" />
          ) : !messages ? (
            <LoadingState />
          ) : messages.length === 0 ? (
            <Empty description="暂无消息" />
          ) : (
            messages.map((msg: any) => (
              <div key={msg.id} style={{
                marginBottom: 12, padding: 12, borderRadius: 8,
                background: msg.role === 'user' ? 'var(--bg-2)' : 'var(--bg-base)',
                borderLeft: msg.agent_name ? `3px solid var(--color-primary)` : undefined
              }}>
                <div style={{ display: 'flex', gap: 8, marginBottom: 4, fontSize: 12 }}>
                  <Tag size="small" color={
                    msg.role === 'user' ? 'blue' :
                    msg.role === 'assistant' ? 'green' :
                    msg.role === 'agent' ? 'purple' : 'gray'
                  }>{msg.role}</Tag>
                  {msg.agent_name && <Tag size="small">{msg.agent_name}</Tag>}
                  <span style={{ color: 'var(--text-disabled)' }}>{new Date(msg.created_at).toLocaleTimeString()}</span>
                </div>
                <Typography.Text style={{ whiteSpace: 'pre-wrap' }}>{msg.content}</Typography.Text>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  )
}
