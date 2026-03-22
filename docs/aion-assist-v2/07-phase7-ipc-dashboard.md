# Phase 7: IPC 桥接 + Dashboard UI

## Chunk 7: 完整管理界面

> **设计师反馈整合：** SWR 替代轮询、事件推送、Arco Icon 替代 emoji、空/加载/错误态、记忆合并到用户详情、通知系统、执行时间线、Onboarding
> **设计规范：** 沿用 AionUi — Arco Design + UnoCSS + CSS 变量主题

---

### 设计系统

```
组件库:       @arco-design/web-react
图标库:       @arco-design/web-react/icon  (设计师建议: 替代 emoji)
样式框架:     UnoCSS
主题系统:     CSS 变量，支持深/浅双模式
数据获取:     SWR + IPC 事件推送  (设计师建议: 替代 3s 轮询)
布局:         侧边栏 250px (可收起 64px) + 内容区 max-width 1200px
间距体系:     8 / 12 / 16 / 24 / 32 px
字体:         14px 正文，系统字体栈
圆角:         8px 卡片，4px 按钮/输入框
```

**色彩体系：**

```css
/* 浅色模式 */
--bg-base: #ffffff;
--bg-1: #f7f8fa;
--bg-2: #f2f3f5;
--bg-3: #e5e6eb;
--text-primary: #1d2129;
--text-secondary: #86909c;
--text-disabled: #c9cdd4;
--border-color: #e5e6eb;
--color-primary: #165dff;
--color-success: #00b42a;
--color-warning: #ff7d00;
--color-danger: #f53f3f;

/* 深色模式 */
--bg-base: #0e0e0e;
--bg-1: #1a1a1a;
--bg-2: #262626;
--bg-3: #333333;
--text-primary: #e5e5e5;
--text-secondary: #a6a6a6;
--text-disabled: #737373;
--border-color: #333333;
--color-primary: #4d9fff;
```

---

### Task 7.1: IPC 桥接层 + 事件推送

**Files:**
- Create: `src/shared/ipcChannels.ts`
- Create: `src/main/bridge/types.ts`
- Create: `src/main/bridge/eventEmitter.ts`
- Create: `src/main/bridge/dashboardBridge.ts`
- Create: `src/main/bridge/userBridge.ts`
- Create: `src/main/bridge/agentBridge.ts`
- Create: `src/main/bridge/conversationBridge.ts`
- Create: `src/main/bridge/memoryBridge.ts`
- Create: `src/main/bridge/logBridge.ts`
- Create: `src/main/bridge/settingsBridge.ts`
- Create: `src/main/bridge/channelBridge.ts`
- Create: `src/main/bridge/index.ts`

- [ ] **Step 1: 定义 IPC 频道（含事件推送）**

```typescript
// src/shared/ipcChannels.ts
export const IPC = {
  // Dashboard
  DASHBOARD_STATS: 'dashboard:stats',
  DASHBOARD_ACTIVITY: 'dashboard:activity',
  HEALTH_CHECK: 'health:check',           // 架构师建议

  // 用户管理
  USER_LIST: 'user:list',
  USER_CREATE: 'user:create',
  USER_DELETE: 'user:delete',
  USER_DETAIL: 'user:detail',              // 用户详情（含记忆+渠道）
  USER_BIND_CHANNEL: 'user:bind-channel',
  USER_UNBIND_CHANNEL: 'user:unbind-channel',
  USER_REGENERATE_TOKEN: 'user:regenerate-token',

  // Agent
  AGENT_LIST: 'agent:list',
  AGENT_CONFIG_GET: 'agent:config:get',
  AGENT_CONFIG_CREATE: 'agent:config:create',
  AGENT_CONFIG_UPDATE: 'agent:config:update',
  AGENT_CONFIG_DELETE: 'agent:config:delete',
  AGENT_TEMPLATE_LIST: 'agent:template:list',  // 产品经理建议: Agent 模板

  // 对话
  CONV_LIST: 'conv:list',
  CONV_MESSAGES: 'conv:messages',

  // 记忆（合并到用户详情 — 设计师建议）
  MEMORY_LIST_BY_USER: 'memory:list-by-user',
  MEMORY_SEARCH: 'memory:search',
  MEMORY_DELETE: 'memory:delete',

  // 日志
  LOG_LIST: 'log:list',
  LOG_COST_SUMMARY: 'log:cost-summary',    // 成本汇总

  // 设置
  SETTINGS_GET: 'settings:get',
  SETTINGS_UPDATE: 'settings:update',
  SETTINGS_TEST_LLM: 'settings:test-llm',
  SETTINGS_TEST_CHANNEL: 'settings:test-channel',

  // 渠道
  CHANNEL_STATUS: 'channel:status',
  CHANNEL_RESTART: 'channel:restart',

  // 调试
  DEBUG_SEND: 'debug:send',
  DEBUG_CANCEL: 'debug:cancel',

  // 系统
  ONBOARDING_STATUS: 'onboarding:status',
  ONBOARDING_COMPLETE: 'onboarding:complete',

  // 实时事件推送 (main → renderer)（设计师建议: 替代轮询）
  EVENT_AGENT_ACTIVITY: 'event:agent:activity',
  EVENT_CHANNEL_STATUS: 'event:channel:status',
  EVENT_DEBUG_MESSAGE: 'event:debug:message',
  EVENT_NOTIFICATION: 'event:notification',   // 设计师建议: 通知系统
  EVENT_TASK_PROGRESS: 'event:task:progress',
} as const
```

- [ ] **Step 2: 实现事件推送（替代轮询 — 设计师建议）**

```typescript
// src/main/bridge/eventEmitter.ts
import { BrowserWindow } from 'electron'

/** 从主进程向渲染进程推送事件 */
export function emitToRenderer(channel: string, data: unknown): void {
  const windows = BrowserWindow.getAllWindows()
  for (const win of windows) {
    if (!win.isDestroyed()) {
      win.webContents.send(channel, data)
    }
  }
}
```

- [ ] **Step 3: 实现各 Bridge**

```typescript
// src/main/bridge/dashboardBridge.ts
import { ipcMain } from 'electron'
import { IPC } from '../../shared/ipcChannels'

export function registerDashboardBridge(deps: any) {
  ipcMain.handle(IPC.DASHBOARD_STATS, async () => {
    const users = deps.userRepo.list()
    const todayLogs = deps.taskLogRepo.getToday()
    const completed = todayLogs.filter((l: any) => l.status === 'completed').length
    const failed = todayLogs.filter((l: any) => l.status === 'failed').length
    const costSummary = deps.costTracker.getTodaySummary()
    return {
      onlineUsers: deps.sessionManager.getActiveCount(),
      totalUsers: users.length,
      activeTasks: todayLogs.filter((l: any) => l.status === 'running').length,
      completedToday: completed,
      failedToday: failed,
      successRate: todayLogs.length > 0 ? Math.round(completed / todayLogs.length * 100) : 100,
      channels: Object.entries(deps.channelManager.getStatus())
        .map(([name, status]) => ({ name, status })),
      todayTokens: costSummary.totalPromptTokens + costSummary.totalCompletionTokens
    }
  })

  ipcMain.handle(IPC.HEALTH_CHECK, async () => ({
    status: 'ok',
    uptime: process.uptime(),
    memory: process.memoryUsage(),
    channels: deps.channelManager.getStatus()
  }))
}
```

- [ ] **Step 4: Commit**

```bash
git add -A
git commit -m "feat: IPC bridge layer with event push, health check, cost summary"
```

---

### Task 7.2: 主题 + 布局 + SWR Hook + 通用组件

**Files:**
- Create: `src/renderer/styles/themes/light.css`
- Create: `src/renderer/styles/themes/dark.css`
- Create: `src/renderer/styles/global.css`
- Create: `src/renderer/hooks/useIpc.ts` — SWR 封装
- Create: `src/renderer/hooks/useIpcEvent.ts`
- Create: `src/renderer/hooks/useTheme.ts`
- Create: `src/renderer/hooks/useNotification.ts`
- Create: `src/renderer/components/EmptyState.tsx`
- Create: `src/renderer/components/LoadingState.tsx`
- Create: `src/renderer/components/ErrorState.tsx`
- Create: `src/renderer/components/NotificationBell.tsx`
- Create: `src/renderer/layout.tsx`
- Create: `src/renderer/sider.tsx`
- Create: `src/renderer/router.tsx`

- [ ] **Step 1: 安装 UI 依赖**

```bash
npm install @arco-design/web-react
npm install swr
npm install unocss @unocss/preset-uno --save-dev
```

- [ ] **Step 2: 实现 SWR 封装的 IPC Hook（设计师建议: 替代 setInterval 轮询）**

```typescript
// src/renderer/hooks/useIpc.ts
import useSWR, { type SWRConfiguration } from 'swr'
import { useCallback } from 'react'

/** SWR 封装 IPC 调用 — 自动缓存、去重、失败重试 */
export function useIpc<T>(channel: string, args?: unknown, options?: SWRConfiguration) {
  const key = args !== undefined ? `${channel}:${JSON.stringify(args)}` : channel

  const fetcher = useCallback(async () => {
    return window.electronAPI.invoke(channel, args) as Promise<T>
  }, [channel, args])

  const { data, error, isLoading, mutate } = useSWR<T>(key, fetcher, {
    revalidateOnFocus: false,
    dedupingInterval: 2000,
    ...options
  })

  return { data: data ?? null, error, loading: isLoading, refresh: mutate }
}
```

```typescript
// src/renderer/hooks/useIpcEvent.ts
import { useEffect, useCallback, useRef } from 'react'

/** 监听主进程事件推送 */
export function useIpcEvent<T>(channel: string, handler: (data: T) => void) {
  const handlerRef = useRef(handler)
  handlerRef.current = handler

  useEffect(() => {
    const cleanup = window.electronAPI.on(channel, (data: unknown) => {
      handlerRef.current(data as T)
    })
    return cleanup
  }, [channel])
}
```

- [ ] **Step 3: 实现统一状态组件（设计师建议: 空/加载/错误态）**

```tsx
// src/renderer/components/EmptyState.tsx
import { Empty } from '@arco-design/web-react'

export function EmptyState({ description = '暂无数据' }: { description?: string }) {
  return (
    <div className="flex items-center justify-center py-16">
      <Empty description={description} />
    </div>
  )
}
```

```tsx
// src/renderer/components/LoadingState.tsx
import { Spin } from '@arco-design/web-react'

export function LoadingState({ tip = '加载中...' }: { tip?: string }) {
  return (
    <div className="flex items-center justify-center py-16">
      <Spin tip={tip} />
    </div>
  )
}
```

```tsx
// src/renderer/components/ErrorState.tsx
import { Result, Button } from '@arco-design/web-react'

export function ErrorState({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <Result status="error" title="出错了" subTitle={message}
      extra={onRetry && <Button type="primary" onClick={onRetry}>重试</Button>}
    />
  )
}
```

- [ ] **Step 4: 实现通知铃铛（设计师建议）**

```tsx
// src/renderer/components/NotificationBell.tsx
import { Badge, Popover, List, Typography } from '@arco-design/web-react'
import { IconNotification } from '@arco-design/web-react/icon'
import { useState } from 'react'
import { useIpcEvent } from '../hooks/useIpcEvent'
import { IPC } from '../../shared/ipcChannels'

interface Notification {
  id: string
  type: 'info' | 'success' | 'warning' | 'error'
  title: string
  message: string
  timestamp: number
}

export function NotificationBell() {
  const [notifications, setNotifications] = useState<Notification[]>([])
  const [unreadCount, setUnreadCount] = useState(0)

  useIpcEvent<Notification>(IPC.EVENT_NOTIFICATION, (data) => {
    setNotifications(prev => [data, ...prev].slice(0, 50))
    setUnreadCount(prev => prev + 1)
  })

  return (
    <Popover
      trigger="click"
      position="br"
      content={
        <div className="w-80 max-h-80 overflow-auto">
          {notifications.length === 0 ? (
            <div className="py-8 text-center text-[var(--text-disabled)]">暂无通知</div>
          ) : (
            <List size="small" dataSource={notifications} render={(item: Notification) => (
              <List.Item key={item.id}>
                <Typography.Text bold>{item.title}</Typography.Text>
                <Typography.Text className="text-xs text-[var(--text-secondary)]">{item.message}</Typography.Text>
              </List.Item>
            )} />
          )}
        </div>
      }
      onVisibleChange={(visible) => { if (visible) setUnreadCount(0) }}
    >
      <Badge count={unreadCount} dot>
        <IconNotification className="text-lg cursor-pointer text-[var(--text-secondary)] hover:text-[var(--text-primary)]" />
      </Badge>
    </Popover>
  )
}
```

- [ ] **Step 5: 实现侧边栏（Arco Icon 替代 emoji — 设计师建议）**

```tsx
// src/renderer/sider.tsx
import { Layout } from '@arco-design/web-react'
import { useNavigate, useLocation } from 'react-router'
import {
  IconDashboard, IconUser, IconRobot, IconMessage,
  IconBook, IconSettings, IconBug
} from '@arco-design/web-react/icon'
import { useIpcEvent } from './hooks/useIpcEvent'
import { IPC } from '../shared/ipcChannels'
import { useState } from 'react'

const NAV_ITEMS = [
  { key: '/',              icon: IconDashboard, label: '总览' },
  { key: '/users',         icon: IconUser,      label: '用户' },
  { key: '/agents',        icon: IconRobot,     label: 'Agent' },
  { key: '/conversations', icon: IconMessage,   label: '对话' },
  { key: '/logs',          icon: IconBook,      label: '日志' },
  { key: '/settings',      icon: IconSettings,  label: '设置' },
]

export function Sider() {
  const navigate = useNavigate()
  const location = useLocation()
  const [channelStatus, setChannelStatus] = useState<Record<string, string>>({})

  // 事件推送替代轮询
  useIpcEvent<Record<string, string>>(IPC.EVENT_CHANNEL_STATUS, setChannelStatus)

  return (
    <Layout.Sider width={250}
      className="border-r border-[var(--border-color)] bg-[var(--bg-1)] flex flex-col">

      <nav className="flex-1 py-2">
        {NAV_ITEMS.map(item => {
          const Icon = item.icon
          const isActive = location.pathname === item.key
          return (
            <div key={item.key}
              onClick={() => navigate(item.key)}
              className={`flex items-center gap-3 px-4 py-2.5 mx-2 rounded-md cursor-pointer
                text-sm transition-colors duration-150
                ${isActive
                  ? 'bg-[var(--color-primary)] bg-opacity-10 text-[var(--color-primary)] font-medium'
                  : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'
                }`}>
              <Icon className="text-base" />
              <span>{item.label}</span>
            </div>
          )
        })}
      </nav>

      <div className="border-t border-[var(--border-color)] p-3 space-y-2">
        {Object.entries(channelStatus).map(([name, status]) => (
          <div key={name} className="flex items-center gap-2 text-xs text-[var(--text-secondary)]">
            <span className={`w-2 h-2 rounded-full ${status === 'running' ? 'bg-[var(--color-success)]' : 'bg-[var(--color-danger)]'}`} />
            <span className="capitalize">{name}</span>
          </div>
        ))}
        <div onClick={() => navigate('/debug')}
          className="flex items-center gap-2 px-2 py-1.5 rounded cursor-pointer
                     text-xs text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]">
          <IconBug /> 调试 Agent
        </div>
      </div>
    </Layout.Sider>
  )
}
```

- [ ] **Step 6: 实现路由（含 Onboarding — 设计师建议）**

```tsx
// src/renderer/router.tsx
import { createBrowserRouter } from 'react-router'
import { AppLayout } from './layout'

export const router = createBrowserRouter([
  {
    element: <AppLayout />,
    children: [
      { index: true,            lazy: () => import('./pages/dashboard/DashboardPage') },
      { path: 'users',          lazy: () => import('./pages/users/UsersPage') },
      { path: 'users/:id',      lazy: () => import('./pages/users/UserDetailPage') },  // 含记忆 Tab
      { path: 'agents',         lazy: () => import('./pages/agents/AgentListPage') },
      { path: 'agents/:id',     lazy: () => import('./pages/agents/AgentConfigPage') },
      { path: 'conversations',  lazy: () => import('./pages/conversations/ConversationsPage') },
      { path: 'logs',           lazy: () => import('./pages/logs/LogsPage') },
      { path: 'settings',       lazy: () => import('./pages/settings/SettingsPage') },
      { path: 'debug',          lazy: () => import('./pages/debug/DebugPage') },
      { path: 'onboarding',     lazy: () => import('./pages/onboarding/OnboardingPage') },
    ]
  }
])
```

- [ ] **Step 7: Commit**

```bash
git add -A
git commit -m "feat: dashboard skeleton - SWR hooks, event push, Arco icons, state components, notifications"
```

---

### Task 7.3: 各页面实现

> 每页都包含：加载态（LoadingState）、空状态（EmptyState）、错误态（ErrorState）

- [ ] **Step 1: 总览页（DashboardPage）** — 统计卡片 + 实时活动流 + 渠道状态 + Token 用量

- [ ] **Step 2: 用户管理页（UsersPage）** — 用户列表 + 添加 Modal

- [ ] **Step 3: 用户详情页（UserDetailPage）** — Tabs: 基本信息 | 渠道绑定 | 记忆浏览 | Agent 配置
  > 设计师建议：记忆页合并到用户详情

- [ ] **Step 4: Agent 配置页（AgentListPage + AgentConfigPage）** — 预设 + 自定义 + 模板，卡片布局

- [ ] **Step 5: 对话监控页（ConversationsPage）** — 左右分栏，消息按 Agent 着色

- [ ] **Step 6: 日志页（LogsPage）** — 可展开行 + 多维筛选 + Token 成本列

- [ ] **Step 7: 设置页（SettingsPage）** — Tabs: LLM 配置 | 渠道配置 | 系统

- [ ] **Step 8: 调试页（DebugPage）** — 含执行时间线组件（设计师建议）

```tsx
// src/renderer/components/ExecutionTimeline.tsx
// 甘特图样式展示多 Agent 并行/串行执行过程
// 每个 Agent 一行，用彩色条表示执行时间段
// 支持展开查看每个 Agent 的输入/输出
```

- [ ] **Step 9: Onboarding 页（设计师建议：首次使用引导）**

```
引导流程:
1. 配置 LLM（必填: 至少一个 LLM 后端）
2. 配置飞书 Bot（可选但推荐）
3. 添加第一个用户
4. 绑定用户到飞书
5. 发送测试消息
```

- [ ] **Step 10: Commit**

```bash
git add -A
git commit -m "feat: dashboard pages - all 8 pages with loading/empty/error states, onboarding"
```
