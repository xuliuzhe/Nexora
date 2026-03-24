import { Outlet, useLocation } from 'react-router'
import { Sider } from './sider'
import { NotificationBell } from './components/NotificationBell'
import { useTheme } from './hooks/useTheme'
import { IconSun, IconMoon } from '@arco-design/web-react/icon'
import './layout.css'

const PAGE_TITLES: Record<string, string> = {
  '/': '总览',
  '/users': '用户管理',
  '/workspaces': '工作空间管理',
  '/agents': 'Agent 管理',
  '/conversations': '对话记录',
  '/logs': '日志',
  '/settings': '设置',
  '/debug': '调试',
  '/skills': '技能管理',
  '/skill-proposals': '技能审核',
}

function getPageTitle(pathname: string): string {
  if (PAGE_TITLES[pathname]) return PAGE_TITLES[pathname]
  for (const [key, title] of Object.entries(PAGE_TITLES)) {
    if (key !== '/' && pathname.startsWith(key)) return title
  }
  return ''
}

export function AppLayout() {
  const { theme, toggle } = useTheme()
  const location = useLocation()
  const pageTitle = getPageTitle(location.pathname)

  return (
    <div className="app-layout">
      <Sider />
      <div className="app-layout-body">
        <header className="app-header">
          <span className="app-header-title">{pageTitle}</span>
          <div className="app-header-actions">
            <button className="app-header-btn" onClick={toggle} aria-label="Toggle theme">
              {theme === 'light' ? <IconMoon /> : <IconSun />}
            </button>
            <NotificationBell />
          </div>
        </header>
        <main className="app-main">
          <div className="app-main-inner">
            <Outlet />
          </div>
        </main>
      </div>
    </div>
  )
}
