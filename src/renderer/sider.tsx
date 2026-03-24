import { useNavigate, useLocation } from 'react-router'
import {
  IconDashboard, IconUser, IconRobot, IconMessage,
  IconBook, IconSettings, IconBug, IconApps, IconShareInternal, IconTool, IconCheckCircle
} from '@arco-design/web-react/icon'
import { useIpcEvent } from './hooks/useIpcEvent'
import { IPC } from '../shared/ipcChannels'
import { useState } from 'react'
import './sider.css'

const NAV_ITEMS = [
  { key: '/',              icon: IconDashboard, label: '总览' },
  { key: '/users',         icon: IconUser,      label: '用户' },
  { key: '/workspaces',    icon: IconApps,      label: '工作空间' },
  { key: '/agents',        icon: IconRobot,     label: 'Agent' },
  { key: '/topology',      icon: IconShareInternal, label: '拓扑' },
  { key: '/conversations', icon: IconMessage,   label: '对话' },
  { key: '/logs',          icon: IconBook,      label: '日志' },
  { key: '/skills',        icon: IconTool,      label: '技能管理' },
  { key: '/skill-proposals', icon: IconCheckCircle, label: '技能审核' },
  { key: '/settings',      icon: IconSettings,  label: '设置' },
]

export function Sider() {
  const navigate = useNavigate()
  const location = useLocation()
  const [channelStatus, setChannelStatus] = useState<Record<string, string>>({})

  useIpcEvent<Record<string, string>>(IPC.EVENT_CHANNEL_STATUS, setChannelStatus)

  return (
    <aside className="sider">
      <div className="sider-brand">
        <div className="sider-brand-icon">N</div>
        <span className="sider-brand-title">灵枢 Nexora</span>
      </div>

      <nav className="sider-nav">
        {NAV_ITEMS.map(item => {
          const Icon = item.icon
          const isActive = location.pathname === item.key ||
            (item.key !== '/' && location.pathname.startsWith(item.key))
          return (
            <div key={item.key}
              onClick={() => navigate(item.key)}
              className={`sider-nav-item${isActive ? ' sider-nav-item--active' : ''}`}>
              <Icon className="sider-nav-item-icon" />
              <span>{item.label}</span>
            </div>
          )
        })}
      </nav>

      <div className="sider-footer">
        {Object.entries(channelStatus).map(([name, status]) => (
          <div key={name} className="sider-channel">
            <span className={`sider-channel-dot sider-channel-dot--${status === 'running' ? 'running' : 'stopped'}`} />
            <span className="sider-channel-name">{name}</span>
          </div>
        ))}
        <div onClick={() => navigate('/chat')} className="sider-debug">
          <IconMessage /> 聊天室
        </div>
      </div>
    </aside>
  )
}
