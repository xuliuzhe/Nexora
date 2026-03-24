import { Tag } from '@arco-design/web-react'
import type { AgentNodeData, AgentStatus } from './types'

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

interface AgentNodeProps {
  agent: AgentNodeData
  selected: boolean
  onClick: () => void
  /** Live status from IPC events, overrides agent.status when provided */
  dynamicStatus?: AgentStatus
  /** Current task description to show under the node when active */
  currentTask?: string
}

export function AgentNode({ agent, selected, onClick, dynamicStatus, currentTask }: AgentNodeProps) {
  const effectiveStatus = dynamicStatus ?? agent.status
  const statusColor = STATUS_COLORS[effectiveStatus]

  return (
    <div
      className={`topo-node topo-node--${agent.layer}${selected ? ' topo-node--selected' : ''}`}
      onClick={onClick}
    >
      <div className="topo-node-header">
        <span className="topo-node-icon">{agent.icon}</span>
        <span className="topo-node-name">{agent.displayName}</span>
      </div>
      <div className="topo-node-status">
        <span
          className={`topo-node-dot${effectiveStatus === 'working' ? ' topo-node-dot--pulse' : ''}`}
          style={{ background: statusColor }}
        />
        <span className="topo-node-status-text">{STATUS_LABELS[effectiveStatus]}</span>
      </div>
      {currentTask && effectiveStatus !== 'idle' && (
        <div className="topo-node-task" title={currentTask}>
          {currentTask}
        </div>
      )}
      {agent.tools.length > 0 && (
        <div className="topo-node-tools">
          {agent.tools.map(t => (
            <Tag key={t} size="small" color="arcoblue">{t}</Tag>
          ))}
        </div>
      )}
    </div>
  )
}
