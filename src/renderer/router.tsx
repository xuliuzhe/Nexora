import { createHashRouter } from 'react-router'
import { AppLayout } from './layout'
import DashboardPage from './pages/dashboard/DashboardPage'
import UsersPage from './pages/users/UsersPage'
import UserDetailPage from './pages/users/UserDetailPage'
import AgentListPage from './pages/agents/AgentListPage'
import AgentConfigPage from './pages/agents/AgentConfigPage'
import WorkspacesPage from './pages/workspaces/WorkspacesPage'
import ConversationsPage from './pages/conversations/ConversationsPage'
import LogsPage from './pages/logs/LogsPage'
import SettingsPage from './pages/settings/SettingsPage'
import ChatRoomPage from './pages/chat/ChatRoomPage'
import OnboardingPage from './pages/onboarding/OnboardingPage'
import TopologyPage from './pages/topology/TopologyPage'

export const router = createHashRouter([
  {
    element: <AppLayout />,
    children: [
      { index: true, Component: DashboardPage },
      { path: 'users', Component: UsersPage },
      { path: 'users/:id', Component: UserDetailPage },
      { path: 'workspaces', Component: WorkspacesPage },
      { path: 'agents', Component: AgentListPage },
      { path: 'agents/:id', Component: AgentConfigPage },
      { path: 'topology', Component: TopologyPage },
      { path: 'conversations', Component: ConversationsPage },
      { path: 'logs', Component: LogsPage },
      { path: 'settings', Component: SettingsPage },
      { path: 'chat', Component: ChatRoomPage },
      { path: 'onboarding', Component: OnboardingPage },
    ]
  }
])
