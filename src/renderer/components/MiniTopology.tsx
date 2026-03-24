import { useState, useEffect, useRef } from 'react'
import { useNavigate } from 'react-router'
import type { AgentActivityEvent } from '../../shared/ipcChannels'
import { useIpc } from '../hooks/useIpc'
import { IPC } from '../../shared/ipcChannels'
import type { AgentNodeData } from '../pages/topology/types'

type AgentStatus = 'idle' | 'working' | 'waiting' | 'collaborating' | 'error'

interface LiveState {
  status: AgentStatus
  task?: string
}

const VALID_STATUSES = new Set<string>(['idle', 'working', 'waiting', 'collaborating', 'error'])

function toAgentStatus(raw: AgentActivityEvent['status']): AgentStatus {
  return VALID_STATUSES.has(raw) ? (raw as AgentStatus) : 'idle'
}

const STATUS_COLOR: Record<AgentStatus, string> = {
  idle: '#6b7280',
  working: '#22c55e',
  waiting: '#eab308',
  collaborating: '#a855f7',
  error: '#ef4444',
}

const LAYER_ORDER: Record<string, number> = {
  director: 0,
  manager: 1,
  worker: 2,
}

interface MiniDotProps {
  agent: AgentNodeData
  liveStatus: AgentStatus
  task?: string
  onClick: () => void
}

function MiniDot({ agent, liveStatus, task, onClick }: MiniDotProps) {
  const color = STATUS_COLOR[liveStatus]
  const isActive = liveStatus !== 'idle'
  const isPulse = liveStatus === 'working' || liveStatus === 'collaborating'

  return (
    <div
      title={`${agent.displayName}${task ? ` — ${task}` : ` (${liveStatus})`}`}
      onClick={(e) => { e.stopPropagation(); onClick() }}
      style={{
        position: 'relative',
        display: 'inline-flex',
        flexDirection: 'column',
        alignItems: 'center',
        gap: 2,
        cursor: 'pointer',
        padding: '2px 3px',
        borderRadius: 6,
        transition: 'background 0.15s ease',
      }}
      onMouseEnter={(e) => {
        ;(e.currentTarget as HTMLDivElement).style.background = 'rgba(255,255,255,0.08)'
      }}
      onMouseLeave={(e) => {
        ;(e.currentTarget as HTMLDivElement).style.background = 'transparent'
      }}
    >
      {/* Emoji icon */}
      <span style={{ fontSize: 14, lineHeight: 1 }}>{agent.icon}</span>

      {/* Status dot */}
      <span
        style={{
          width: 6,
          height: 6,
          borderRadius: '50%',
          background: color,
          flexShrink: 0,
          display: 'block',
          boxShadow: isActive ? `0 0 0 0 ${color}` : undefined,
          animation: isPulse ? 'miniTopoP 1.5s ease-in-out infinite' : undefined,
        }}
      />
    </div>
  )
}

export function MiniTopology() {
  const navigate = useNavigate()
  const [collapsed, setCollapsed] = useState(true)
  const [agentStatuses, setAgentStatuses] = useState<Map<string, LiveState>>(new Map())
  const timersRef = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map())

  const { data } = useIpc<AgentNodeData[]>(IPC.AGENT_TOPOLOGY_STATE)
  const agents = data ?? []

  useEffect(() => {
    const handler = (event: AgentActivityEvent) => {
      const newStatus = toAgentStatus(event.status)

      setAgentStatuses(prev => {
        const next = new Map(prev)
        next.set(event.agentName, {
          status: newStatus,
          task: event.description,
        })
        return next
      })

      if (event.status === 'completed') {
        // Brief green flash then back to idle after 2s
        const key = event.agentName
        const existing = timersRef.current.get(key)
        if (existing) clearTimeout(existing)
        const t = setTimeout(() => {
          setAgentStatuses(prev => {
            const current = prev.get(key)
            if (current?.status !== 'idle') {
              const next = new Map(prev)
              next.set(key, { status: 'idle' })
              return next
            }
            return prev
          })
          timersRef.current.delete(key)
        }, 2000)
        timersRef.current.set(key, t)
      }
    }

    window.electronAPI.onAgentActivity(handler)
    return () => {
      window.electronAPI.offAgentActivity()
      timersRef.current.forEach(t => clearTimeout(t))
      timersRef.current.clear()
    }
  }, [])

  const getLiveState = (name: string): LiveState =>
    agentStatuses.get(name) ?? { status: 'idle' }

  // Sort agents by layer
  const sorted = [...agents].sort(
    (a, b) => (LAYER_ORDER[a.layer] ?? 3) - (LAYER_ORDER[b.layer] ?? 3)
  )

  const director = sorted.filter(a => a.layer === 'director')
  const managers = sorted.filter(a => a.layer === 'manager')
  const workers = sorted.filter(a => a.layer === 'worker')

  // Count actively working agents for the collapsed badge
  const activeCount = agents.filter(a => {
    const s = getLiveState(a.name).status
    return s !== 'idle'
  }).length

  const handleAgentClick = () => {
    navigate('/topology')
  }

  return (
    <div
      style={{
        borderTop: '1px solid var(--color-border)',
        background: 'var(--color-bg-2)',
        userSelect: 'none',
      }}
    >
      {/* Header bar — always visible */}
      <div
        onClick={() => setCollapsed(c => !c)}
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          padding: '5px 12px',
          cursor: 'pointer',
          fontSize: 12,
          color: 'var(--color-text-3)',
          transition: 'background 0.15s',
        }}
        onMouseEnter={(e) => {
          ;(e.currentTarget as HTMLDivElement).style.background = 'var(--color-fill-2)'
        }}
        onMouseLeave={(e) => {
          ;(e.currentTarget as HTMLDivElement).style.background = 'transparent'
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <span style={{ fontSize: 13 }}>🗂️</span>
          <span style={{ fontWeight: 500 }}>Agent 活动</span>
          {activeCount > 0 && (
            <span
              style={{
                background: '#22c55e',
                color: '#fff',
                borderRadius: 8,
                padding: '0 5px',
                fontSize: 11,
                fontWeight: 600,
                lineHeight: '16px',
                display: 'inline-block',
                animation: 'miniTopoBadge 1.5s ease-in-out infinite',
              }}
            >
              {activeCount}
            </span>
          )}
        </div>
        <span style={{ fontSize: 10, opacity: 0.5 }}>{collapsed ? '▲' : '▼'}</span>
      </div>

      {/* Expandable body */}
      <div
        style={{
          overflow: 'hidden',
          maxHeight: collapsed ? 0 : 120,
          opacity: collapsed ? 0 : 1,
          transition: 'max-height 0.25s ease, opacity 0.2s ease',
        }}
      >
        <div
          style={{
            padding: '6px 12px 10px',
            display: 'flex',
            flexDirection: 'column',
            gap: 4,
          }}
        >
          {agents.length === 0 ? (
            <div style={{ fontSize: 12, color: 'var(--color-text-4)', textAlign: 'center', padding: '8px 0' }}>
              无 Agent 数据
            </div>
          ) : (
            <>
              {/* Layer rows */}
              {director.length > 0 && (
                <div style={{ display: 'flex', alignItems: 'center', gap: 2 }}>
                  <span style={{ fontSize: 10, color: 'var(--color-text-4)', width: 28, flexShrink: 0 }}>总监</span>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 1, flexWrap: 'nowrap' }}>
                    {director.map(a => {
                      const live = getLiveState(a.name)
                      return (
                        <MiniDot
                          key={a.name}
                          agent={a}
                          liveStatus={live.status}
                          task={live.task}
                          onClick={handleAgentClick}
                        />
                      )
                    })}
                  </div>
                </div>
              )}

              {managers.length > 0 && (
                <div style={{ display: 'flex', alignItems: 'center', gap: 2 }}>
                  <span style={{ fontSize: 10, color: 'var(--color-text-4)', width: 28, flexShrink: 0 }}>经理</span>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 1, flexWrap: 'wrap' }}>
                    {managers.map(a => {
                      const live = getLiveState(a.name)
                      return (
                        <MiniDot
                          key={a.name}
                          agent={a}
                          liveStatus={live.status}
                          task={live.task}
                          onClick={handleAgentClick}
                        />
                      )
                    })}
                  </div>
                </div>
              )}

              {workers.length > 0 && (
                <div style={{ display: 'flex', alignItems: 'center', gap: 2 }}>
                  <span style={{ fontSize: 10, color: 'var(--color-text-4)', width: 28, flexShrink: 0 }}>员工</span>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 1, flexWrap: 'wrap' }}>
                    {workers.map(a => {
                      const live = getLiveState(a.name)
                      return (
                        <MiniDot
                          key={a.name}
                          agent={a}
                          liveStatus={live.status}
                          task={live.task}
                          onClick={handleAgentClick}
                        />
                      )
                    })}
                  </div>
                </div>
              )}

              {/* Footer hint */}
              <div style={{ fontSize: 10, color: 'var(--color-text-4)', marginTop: 2 }}>
                点击 Agent 图标跳转到完整拓扑页
              </div>
            </>
          )}
        </div>
      </div>

      <style>{`
        @keyframes miniTopoP {
          0%, 100% { box-shadow: 0 0 0 0 rgba(34,197,94,0.5); }
          50% { box-shadow: 0 0 0 4px rgba(34,197,94,0); }
        }
        @keyframes miniTopoBadge {
          0%, 100% { opacity: 1; }
          50% { opacity: 0.65; }
        }
      `}</style>
    </div>
  )
}
