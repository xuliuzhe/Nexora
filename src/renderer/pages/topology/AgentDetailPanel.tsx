import { useState } from 'react'
import { Tag, Descriptions } from '@arco-design/web-react'
import { IconClose, IconMessage } from '@arco-design/web-react/icon'
import type { AgentNodeData, AgentStatus } from './types'
import { TopologyChat } from './TopologyChat'

const STATUS_COLORS: Record<AgentStatus, string> = {
  idle: '#6b7280',
  working: '#22c55e',
  waiting: '#eab308',
  collaborating: '#a855f7',
  error: '#ef4444',
}

const STATUS_LABELS: Record<AgentStatus, string> = {
  idle: '空闲',
  working: '工作中',
  waiting: '等待中',
  collaborating: '协作中',
  error: '异常',
}

const LAYER_LABELS: Record<string, string> = {
  director: '总监层',
  manager: '经理层',
  worker: '员工层',
}

interface AgentDetailPanelProps {
  agent: AgentNodeData | null
  onClose: () => void
  /** Active roomId for this agent from the latest AgentActivityEvent */
  roomId?: string
  /** Navigate callback — pass useNavigate() result from parent */
  onNavigateToRoom?: (roomId: string) => void
  userId?: string
  workspaceId?: string
}

export function AgentDetailPanel({ agent, onClose, roomId, onNavigateToRoom, userId, workspaceId }: AgentDetailPanelProps) {
  const [chatOpen, setChatOpen] = useState(false)
  if (!agent) return null

  return (
    <div className="topo-detail">
      <div className="topo-detail-header">
        <div className="topo-detail-title">
          <span className="topo-detail-icon">{agent.icon}</span>
          <span>{agent.displayName}</span>
        </div>
        <button className="topo-detail-close" onClick={onClose}>
          <IconClose />
        </button>
      </div>

      <div className={`topo-detail-body${chatOpen ? ' topo-detail-body--compact' : ''}`}>
        <Descriptions
          column={1}
          size="small"
          labelStyle={{ color: 'var(--text-secondary)', paddingRight: 16 }}
          data={[
            { label: '内部名称', value: agent.name },
            { label: '层级', value: LAYER_LABELS[agent.layer] ?? agent.layer },
            {
              label: '状态',
              value: (
                <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <span
                    style={{
                      width: 8, height: 8, borderRadius: '50%',
                      background: STATUS_COLORS[agent.status], display: 'inline-block',
                    }}
                  />
                  {STATUS_LABELS[agent.status]}
                </span>
              ),
            },
            {
              label: '上级',
              value: agent.managerName ?? (agent.layer === 'director' ? '无（最高层）' : '-'),
            },
          ]}
        />

        {/* "查看聊天室" button — shown when agent has an active roomId */}
        {roomId && onNavigateToRoom && (
          <div className="topo-detail-section">
            <button
              onClick={() => onNavigateToRoom(roomId)}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
                padding: '6px 14px',
                borderRadius: 8,
                border: '1px solid var(--primary)',
                background: 'rgba(77,159,255,0.08)',
                color: 'var(--primary)',
                fontSize: 13,
                fontWeight: 500,
                cursor: 'pointer',
                width: '100%',
                justifyContent: 'center',
                transition: 'background 0.15s ease',
              }}
              onMouseEnter={(e) => {
                ;(e.currentTarget as HTMLButtonElement).style.background = 'rgba(77,159,255,0.16)'
              }}
              onMouseLeave={(e) => {
                ;(e.currentTarget as HTMLButtonElement).style.background = 'rgba(77,159,255,0.08)'
              }}
            >
              <IconMessage />
              查看聊天室
            </button>
          </div>
        )}

        <div className="topo-detail-section">
          <div className="topo-detail-section-title">描述</div>
          <div className="topo-detail-section-content">{agent.description}</div>
        </div>

        <div className="topo-detail-section">
          <div className="topo-detail-section-title">能力</div>
          <div className="topo-detail-tags">
            {agent.capabilities.map(c => (
              <Tag key={c} size="small" color="green">{c}</Tag>
            ))}
            {agent.capabilities.length === 0 && (
              <span className="topo-detail-empty">无</span>
            )}
          </div>
        </div>

        <div className="topo-detail-section">
          <div className="topo-detail-section-title">工具</div>
          <div className="topo-detail-tags">
            {agent.tools.map(t => (
              <Tag key={t} size="small" color="arcoblue">{t}</Tag>
            ))}
            {agent.tools.length === 0 && (
              <span className="topo-detail-empty">无</span>
            )}
          </div>
        </div>

        {agent.workerNames && agent.workerNames.length > 0 && (
          <div className="topo-detail-section">
            <div className="topo-detail-section-title">下属员工</div>
            <div className="topo-detail-tags">
              {agent.workerNames.map(w => (
                <Tag key={w} size="small" color="purple">{w}</Tag>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Chat toggle bar */}
      {userId && workspaceId && (
        <div className="topo-chat-toggle">
          <button
            className="topo-chat-toggle-btn"
            onClick={() => setChatOpen(prev => !prev)}
          >
            <IconMessage />
            {chatOpen ? '收起对话' : '发起对话'}
          </button>
        </div>
      )}

      {/* Embedded chat panel */}
      {chatOpen && userId && workspaceId && (
        <TopologyChat
          agentName={agent.name}
          agentDisplayName={agent.displayName}
          userId={userId}
          workspaceId={workspaceId}
        />
      )}
    </div>
  )
}

