import { Card, Grid, Statistic, Tag } from '@arco-design/web-react'
import { IconUser, IconCheck, IconClose, IconThunderbolt } from '@arco-design/web-react/icon'
import { useIpc } from '../../hooks'
import { useIpcEvent } from '../../hooks/useIpcEvent'
import { IPC } from '../../../shared/ipcChannels'
import { LoadingState } from '../../components'
import { useState } from 'react'
import './dashboard.css'

const { Row, Col } = Grid

interface DashboardStats {
  onlineUsers: number
  totalUsers: number
  activeTasks: number
  completedToday: number
  failedToday: number
  successRate: number
  channels: Array<{ name: string; status: string }>
  todayTokens: number
}

export default function DashboardPage() {
  const { data: stats, loading, refresh } = useIpc<DashboardStats>(IPC.DASHBOARD_STATS, undefined, {
    refreshInterval: 30000
  })
  const [activities, setActivities] = useState<Array<{ agent: string; action: string; time: number }>>([])

  useIpcEvent<{ agent: string; action: string; time: number }>(IPC.EVENT_AGENT_ACTIVITY, (data) => {
    setActivities(prev => [data, ...prev].slice(0, 20))
  })

  if (loading) return <LoadingState />

  return (
    <div>
      <Row gutter={20} className="dashboard-stats">
        <Col span={6}>
          <Card className="dashboard-stat-card">
            <div className="dashboard-stat-icon dashboard-stat-icon--users">
              <IconUser />
            </div>
            <Statistic title="在线用户" value={stats?.onlineUsers ?? 0}
              suffix={<span style={{ fontSize: 14, color: 'var(--text-secondary)' }}>/ {stats?.totalUsers ?? 0}</span>} />
          </Card>
        </Col>
        <Col span={6}>
          <Card className="dashboard-stat-card">
            <div className="dashboard-stat-icon dashboard-stat-icon--completed">
              <IconCheck />
            </div>
            <Statistic title="今日完成" value={stats?.completedToday ?? 0}
              styleValue={{ color: 'var(--success)' }} />
          </Card>
        </Col>
        <Col span={6}>
          <Card className="dashboard-stat-card">
            <div className="dashboard-stat-icon dashboard-stat-icon--failed">
              <IconClose />
            </div>
            <Statistic title="今日失败" value={stats?.failedToday ?? 0}
              styleValue={{ color: stats?.failedToday ? 'var(--danger)' : undefined }} />
          </Card>
        </Col>
        <Col span={6}>
          <Card className="dashboard-stat-card">
            <div className="dashboard-stat-icon dashboard-stat-icon--tokens">
              <IconThunderbolt />
            </div>
            <Statistic title="Token 用量" value={stats?.todayTokens ?? 0} />
          </Card>
        </Col>
      </Row>

      <Row gutter={20}>
        <Col span={16}>
          <Card title="实时活动">
            {activities.length === 0 ? (
              <div className="dashboard-empty">暂无活动</div>
            ) : (
              <div style={{ maxHeight: 320, overflowY: 'auto' }}>
                {activities.map((a, i) => (
                  <div key={i} className="dashboard-activity-row">
                    <Tag color="arcoblue" size="small">{a.agent}</Tag>
                    <span className="dashboard-activity-action">{a.action}</span>
                    <span className="dashboard-activity-time">
                      {new Date(a.time).toLocaleTimeString()}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </Card>
        </Col>
        <Col span={8}>
          <Card title="渠道状态">
            {(stats?.channels ?? []).map(ch => (
              <div key={ch.name} className="dashboard-channel-row">
                <span className="dashboard-channel-name">{ch.name}</span>
                <Tag color={ch.status === 'running' ? 'green' : 'red'} size="small">
                  {ch.status === 'running' ? '运行中' : '已停止'}
                </Tag>
              </div>
            ))}
            {(stats?.channels ?? []).length === 0 && (
              <div className="dashboard-empty">暂无渠道</div>
            )}
          </Card>
          <Card title="成功率" style={{ marginTop: 16 }} className="dashboard-success-value">
            <Statistic value={stats?.successRate ?? 100} suffix="%" styleValue={{
              color: (stats?.successRate ?? 100) >= 90 ? 'var(--success)' : 'var(--warning)'
            }} />
          </Card>
        </Col>
      </Row>
    </div>
  )
}
