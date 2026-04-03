import { createHashRouter } from 'react-router'
import { AppLayout } from './layout'
import DashboardPage from './pages/dashboard/DashboardPage'
import UsersPage from './pages/users/UsersPage'
import UserDetailPage from './pages/users/UserDetailPage'
import AgentListPage from './pages/agents/AgentListPage'
import AgentConfigPage from './pages/agents/AgentConfigPage'
import AgentConfigChatPage from './pages/agents/AgentConfigChatPage'
import WorkspacesPage from './pages/workspaces/WorkspacesPage'
import ConversationsPage from './pages/conversations/ConversationsPage'
import LogsPage from './pages/logs/LogsPage'
import TraceListPage from './pages/logs/TraceListPage'
import TraceDetailPage from './pages/logs/TraceDetailPage'
import SettingsPage from './pages/settings/SettingsPage'
import ChatRoomPage from './pages/chat/ChatRoomPage'
import OnboardingPage from './pages/onboarding/OnboardingPage'
import TopologyPage from './pages/topology/TopologyPage'
import SkillListPage from './pages/skills/SkillListPage'
import SkillEditPage from './pages/skills/SkillEditPage'
import SkillVersionsPage from './pages/skills/SkillVersionsPage'
import SkillProposalsPage from './pages/skills/SkillProposalsPage'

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
      { path: 'agents/config-chat', Component: AgentConfigChatPage },
      { path: 'agents/config-chat/:agentId', Component: AgentConfigChatPage },
      { path: 'topology', Component: TopologyPage },
      { path: 'conversations', Component: ConversationsPage },
      { path: 'logs', Component: TraceListPage },
      { path: 'logs/trace/:traceId', Component: TraceDetailPage },
      { path: 'settings', Component: SettingsPage },
      { path: 'chat', Component: ChatRoomPage },
      { path: 'onboarding', Component: OnboardingPage },
      { path: 'skills', Component: SkillListPage },
      { path: 'skills/new', Component: SkillEditPage },
      { path: 'skills/:id', Component: SkillEditPage },
      { path: 'skills/:id/versions', Component: SkillVersionsPage },
      { path: 'skill-proposals', Component: SkillProposalsPage },
    ]
  }
])
