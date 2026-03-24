import { useState, useEffect, useRef, useCallback } from 'react'
import { Button, Tabs, Switch } from '@arco-design/web-react'
import { IconDelete, IconDown, IconUp } from '@arco-design/web-react/icon'
import { IPC } from '../../../shared/ipcChannels'
import type { AgentLogEntry } from '../../../main/agent/AgentLogger'

const TabPane = Tabs.TabPane

/** Agent tab definitions (name → display) */
const AGENT_TABS: Array<{ key: string; label: string }> = [
  { key: '__all__', label: '全部' },
  { key: 'director', label: '👔 总监' },
  { key: 'research_mgr', label: '🔬 研究经理' },
  { key: 'dev_mgr', label: '💻 开发经理' },
  { key: 'content_mgr', label: '📝 内容经理' },
  { key: 'data_mgr', label: '📊 数据经理' },
]

/** Color by log level */
function levelColor(level: string): string {
  switch (level) {
    case 'warn': return '#eab308'
    case 'error': return '#ef4444'
    case 'debug': return '#6b7280'
    default: return 'var(--text-primary)'
  }
}

/** Color by agent layer */
function layerColor(layer: string): string {
  switch (layer) {
    case 'director': return '#ef4444'
    case 'manager': return '#3b82f6'
    case 'worker': return '#22c55e'
    default: return 'var(--text-secondary)'
  }
}

/** Format timestamp as HH:MM:SS.mmm */
function formatTs(ts: number): string {
  const d = new Date(ts)
  const hh = String(d.getHours()).padStart(2, '0')
  const mm = String(d.getMinutes()).padStart(2, '0')
  const ss = String(d.getSeconds()).padStart(2, '0')
  const ms = String(d.getMilliseconds()).padStart(3, '0')
  return `${hh}:${mm}:${ss}.${ms}`
}

export function AgentLogPanel({ collapsed, onToggle }: { collapsed: boolean; onToggle: () => void }) {
  const [logs, setLogs] = useState<AgentLogEntry[]>([])
  const [activeTab, setActiveTab] = useState('__all__')
  const [autoScroll, setAutoScroll] = useState(true)
  const scrollRef = useRef<HTMLDivElement>(null)

  // Load initial logs
  useEffect(() => {
    window.electronAPI.invoke(IPC.AGENT_LOG_LIST).then((data) => {
      setLogs(data as AgentLogEntry[])
    })
  }, [])

  // Subscribe to real-time log events
  useEffect(() => {
    const cleanup = window.electronAPI.onAgentLog((entry: AgentLogEntry) => {
      setLogs(prev => {
        const next = [...prev, entry]
        // Keep at most 1000 entries in the UI to prevent memory issues
        if (next.length > 1000) return next.slice(next.length - 1000)
        return next
      })
    })
    return () => {
      cleanup()
    }
  }, [])

  // Auto-scroll to bottom
  useEffect(() => {
    if (autoScroll && scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight
    }
  }, [logs, autoScroll, collapsed])

  const handleClear = useCallback(() => {
    if (activeTab === '__all__') {
      window.electronAPI.invoke(IPC.AGENT_LOG_CLEAR)
      setLogs([])
    } else {
      window.electronAPI.invoke(IPC.AGENT_LOG_CLEAR, activeTab)
      setLogs(prev => prev.filter(l => l.agentName !== activeTab))
    }
  }, [activeTab])

  // Filter logs by active tab
  const filteredLogs = activeTab === '__all__'
    ? logs
    : logs.filter(l => l.agentName === activeTab)

  if (collapsed) {
    return (
      <div className="agent-log-collapsed" onClick={onToggle}>
        <span className="agent-log-collapsed-title">
          <IconUp /> Agent 日志 ({logs.length})
        </span>
      </div>
    )
  }

  return (
    <div className="agent-log-panel">
      <div className="agent-log-header">
        <div className="agent-log-header-left">
          <span className="agent-log-title">Agent 日志</span>
          <span className="agent-log-count">({filteredLogs.length} 条)</span>
        </div>
        <div className="agent-log-header-right">
          <span className="agent-log-auto-scroll-label">自动滚动</span>
          <Switch
            size="small"
            checked={autoScroll}
            onChange={setAutoScroll}
          />
          <Button
            size="mini"
            type="text"
            icon={<IconDelete />}
            onClick={handleClear}
          >
            清除
          </Button>
          <Button
            size="mini"
            type="text"
            icon={<IconDown />}
            onClick={onToggle}
          >
            收起
          </Button>
        </div>
      </div>

      <Tabs
        size="small"
        activeTab={activeTab}
        onChange={setActiveTab}
        className="agent-log-tabs"
      >
        {AGENT_TABS.map(tab => (
          <TabPane key={tab.key} title={tab.label} />
        ))}
      </Tabs>

      <div className="agent-log-body" ref={scrollRef}>
        {filteredLogs.length === 0 ? (
          <div className="agent-log-empty">暂无日志</div>
        ) : (
          filteredLogs.map((entry, i) => (
            <div key={`${entry.timestamp}-${i}`} className="agent-log-entry">
              <span className="agent-log-ts">{formatTs(entry.timestamp)}</span>
              <span
                className="agent-log-agent"
                style={{ color: layerColor(entry.agentLayer) }}
              >
                [{entry.agentName}]
              </span>
              <span
                className="agent-log-level"
                style={{ color: levelColor(entry.level) }}
              >
                {entry.level.toUpperCase()}
              </span>
              <span
                className="agent-log-message"
                style={{ color: levelColor(entry.level) }}
              >
                {entry.message}
              </span>
            </div>
          ))
        )}
      </div>
    </div>
  )
}
