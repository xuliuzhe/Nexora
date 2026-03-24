import { useState, useEffect, useRef } from 'react'
import type { AgentActivityEvent } from '../../shared/ipcChannels'

interface AgentActivityBarProps {
  roomId: string
}

const AGENT_ICONS: Record<string, string> = {
  director: '👔',
  research_mgr: '🔬',
  dev_mgr: '💻',
  content_mgr: '📝',
  data_mgr: '📊',
  search_agent: '🔍',
  analyst_agent: '📈',
  coding_agent: '⌨️',
  test_agent: '🧪',
  writer_agent: '✍️',
  design_agent: '🎨',
  etl_agent: '⚙️',
  viz_agent: '📉',
  coding: '⌨️',
  research: '🔬',
  file: '📁',
  summary: '📋',
}

const STATUS_TEXT: Record<string, string> = {
  working: '处理中...',
  waiting: '等待中',
  collaborating: '协作中...',
  error: '出错',
  completed: '已完成',
  idle: '',
}

const STATUS_COLOR: Record<string, string> = {
  working: '#165DFF',
  waiting: '#86909C',
  collaborating: '#7816FF',
  error: '#F53F3F',
  completed: '#00B42A',
  idle: '#86909C',
}

const STATUS_BG: Record<string, string> = {
  working: 'rgba(22,93,255,0.10)',
  waiting: 'rgba(134,144,156,0.10)',
  collaborating: 'rgba(120,22,255,0.10)',
  error: 'rgba(245,63,63,0.10)',
  completed: 'rgba(0,180,42,0.10)',
  idle: 'rgba(134,144,156,0.10)',
}

interface ActiveAgent {
  agentName: string
  status: AgentActivityEvent['status']
  description?: string
  taskId: string
  // timestamp when it became completed/idle (for auto-removal)
  doneAt?: number
  // for fade-out animation
  removing?: boolean
}

function getAgentIcon(name: string): string {
  const lower = name.toLowerCase()
  for (const key of Object.keys(AGENT_ICONS)) {
    if (lower.includes(key)) return AGENT_ICONS[key]
  }
  return '🤖'
}

function getAgentLabel(name: string): string {
  // Convert snake_case/camelCase to readable label
  return name
    .replace(/_/g, ' ')
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .replace(/\b\w/g, (c) => c.toUpperCase())
}

export function AgentActivityBar({ roomId }: AgentActivityBarProps) {
  const [agents, setAgents] = useState<Map<string, ActiveAgent>>(new Map())
  // track timeouts for auto-removal
  const timersRef = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map())

  useEffect(() => {
    window.electronAPI.onAgentActivity((event: AgentActivityEvent) => {
      // Filter: show if no roomId on event, or if it matches the current room
      if (event.roomId && event.roomId !== roomId) return

      const key = event.agentName

      setAgents((prev) => {
        const next = new Map(prev)

        if (event.status === 'idle') {
          // Remove immediately on idle
          next.delete(key)
          return next
        }

        const updated: ActiveAgent = {
          agentName: event.agentName,
          status: event.status,
          description: event.description,
          taskId: event.taskId,
          doneAt: event.status === 'completed' ? Date.now() : undefined,
          removing: false,
        }
        next.set(key, updated)

        // Clear any pending removal timer if agent is active again
        if (event.status !== 'completed') {
          const existingTimer = timersRef.current.get(key)
          if (existingTimer) {
            clearTimeout(existingTimer)
            timersRef.current.delete(key)
          }
        }

        return next
      })

      // Schedule removal when completed
      if (event.status === 'completed') {
        // First start fade-out after 2s, then remove after 3s
        const fadeTimer = setTimeout(() => {
          setAgents((prev) => {
            const next = new Map(prev)
            const agent = next.get(key)
            if (agent) next.set(key, { ...agent, removing: true })
            return next
          })
          const removeTimer = setTimeout(() => {
            setAgents((prev) => {
              const next = new Map(prev)
              next.delete(key)
              return next
            })
            timersRef.current.delete(key)
          }, 400) // duration of fade-out
          timersRef.current.set(key + '_remove', removeTimer)
        }, 2000)
        timersRef.current.set(key, fadeTimer)
      }
    })

    return () => {
      window.electronAPI.offAgentActivity()
      // Clear all timers on unmount
      timersRef.current.forEach((t) => clearTimeout(t))
      timersRef.current.clear()
    }
  }, [roomId])

  const activeAgents = Array.from(agents.values())
  const visible = activeAgents.length > 0

  return (
    <div
      style={{
        overflow: 'hidden',
        maxHeight: visible ? 48 : 0,
        opacity: visible ? 1 : 0,
        transition: 'max-height 0.25s ease, opacity 0.25s ease',
        padding: visible ? '0 16px' : 0,
        background: 'var(--color-bg-1)',
        borderTop: visible ? '1px solid var(--color-border)' : 'none',
        display: 'flex',
        alignItems: 'center',
        gap: 8,
        flexWrap: 'nowrap',
        minHeight: visible ? 48 : 0,
      }}
    >
      {activeAgents.map((agent) => {
        const icon = getAgentIcon(agent.agentName)
        const label = getAgentLabel(agent.agentName)
        const statusText = STATUS_TEXT[agent.status] ?? agent.status
        const color = STATUS_COLOR[agent.status] ?? STATUS_COLOR.working
        const bg = STATUS_BG[agent.status] ?? STATUS_BG.working
        const isAnimating = agent.status === 'working' || agent.status === 'collaborating'

        return (
          <div
            key={agent.agentName}
            title={agent.description ?? `${label} — ${statusText}`}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 5,
              padding: '3px 10px',
              borderRadius: 20,
              background: bg,
              border: `1px solid ${color}33`,
              fontSize: 12,
              color,
              whiteSpace: 'nowrap',
              opacity: agent.removing ? 0 : 1,
              transform: agent.removing ? 'scale(0.85)' : 'scale(1)',
              transition: 'opacity 0.35s ease, transform 0.35s ease',
              cursor: 'default',
            }}
          >
            <span
              style={{
                display: 'inline-block',
                animation: isAnimating ? 'agentPulse 1.4s ease-in-out infinite' : 'none',
              }}
            >
              {icon}
            </span>
            <span style={{ fontWeight: 500 }}>{label}</span>
            {statusText && (
              <span style={{ opacity: 0.85 }}>{statusText}</span>
            )}
          </div>
        )
      })}

      <style>{`
        @keyframes agentPulse {
          0%, 100% { opacity: 1; transform: scale(1); }
          50% { opacity: 0.6; transform: scale(1.15); }
        }
      `}</style>
    </div>
  )
}
