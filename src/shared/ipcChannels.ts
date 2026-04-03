/** Shape of the agent activity events emitted via EVENT_AGENT_ACTIVITY */
export interface AgentActivityEvent {
  agentName: string
  role: 'router' | 'executor'
  status: 'idle' | 'working' | 'waiting' | 'collaborating' | 'error' | 'completed'
  eventType: string
  taskId: string
  roomId?: string
  description?: string
  timestamp: number
}

export const IPC = {
  // Dashboard
  DASHBOARD_STATS: 'dashboard:stats',
  DASHBOARD_ACTIVITY: 'dashboard:activity',
  HEALTH_CHECK: 'health:check',

  // User management
  USER_LIST: 'user:list',
  USER_CREATE: 'user:create',
  USER_DELETE: 'user:delete',
  USER_DETAIL: 'user:detail',
  USER_BIND_CHANNEL: 'user:bind-channel',
  USER_UNBIND_CHANNEL: 'user:unbind-channel',
  USER_REGENERATE_TOKEN: 'user:regenerate-token',

  // Workspace
  WORKSPACE_LIST: 'workspace:list',
  WORKSPACE_CREATE: 'workspace:create',
  WORKSPACE_UPDATE: 'workspace:update',
  WORKSPACE_DELETE: 'workspace:delete',
  WORKSPACE_GET_DEFAULT: 'workspace:get-default',
  WORKSPACE_STATS: 'workspace:stats',
  WORKSPACE_ADMIN_OVERVIEW: 'workspace:admin:overview',

  // Agent
  AGENT_LIST: 'agent:list',
  AGENT_CONFIG_GET: 'agent:config:get',
  AGENT_CONFIG_CREATE: 'agent:config:create',
  AGENT_CONFIG_UPDATE: 'agent:config:update',
  AGENT_CONFIG_DELETE: 'agent:config:delete',
  AGENT_TEMPLATE_LIST: 'agent:template:list',
  AGENT_TOPOLOGY_STATE: 'agent:topology:state',
  AGENT_SKILLS_BIND: 'agent:skills:bind',
  AGENT_SKILLS_UNBIND: 'agent:skills:unbind',
  AGENT_SKILLS_LIST: 'agent:skills:list',

  // Agent Profile
  AGENT_PROFILE_RELOAD: 'agent:profile:reload',
  AGENT_PROFILE_SCAFFOLD: 'agent:profile:scaffold',
  AGENT_PROFILE_EXPORT: 'agent:profile:export',
  AGENT_PROFILE_STATUS: 'agent:profile:status',
  AGENT_PROFILE_OPEN_DIR: 'agent:profile:open-dir',

  // Conversation
  CONV_LIST: 'conv:list',
  CONV_MESSAGES: 'conv:messages',

  // Memory
  MEMORY_LIST_BY_USER: 'memory:list-by-user',
  MEMORY_SEARCH: 'memory:search',
  MEMORY_DELETE: 'memory:delete',

  // Logs
  LOG_LIST: 'log:list',
  LOG_LIST_TREE: 'log:list:tree',
  LOG_COST_SUMMARY: 'log:cost-summary',

  // Settings
  SETTINGS_GET: 'settings:get',
  SETTINGS_UPDATE: 'settings:update',
  SETTINGS_TEST_LLM: 'settings:test-llm',
  SETTINGS_TEST_CHANNEL: 'settings:test-channel',

  // Channel
  CHANNEL_STATUS: 'channel:status',
  CHANNEL_RESTART: 'channel:restart',

  // Debug
  DEBUG_SEND: 'debug:send',
  DEBUG_CANCEL: 'debug:cancel',

  // Chat
  CHAT_ROOM_LIST: 'chat:room:list',
  CHAT_ROOM_CREATE: 'chat:room:create',
  CHAT_ROOM_DELETE: 'chat:room:delete',
  CHAT_HISTORY: 'chat:history',
  CHAT_SEND: 'chat:send',
  CHAT_CANCEL: 'chat:cancel',
  CHAT_ROOM_AGENT: 'chat:room:agent',

  // Skills
  SKILL_LIST: 'skill:list',
  SKILL_GET: 'skill:get',
  SKILL_TOGGLE: 'skill:toggle',
  SKILL_INSTALL: 'skill:install',
  SKILL_UNINSTALL: 'skill:uninstall',
  SKILL_CREATE: 'skill:create',
  SKILL_UPDATE: 'skill:update',
  SKILL_DELETE: 'skill:delete',
  SKILL_VERSIONS: 'skill:versions',
  SKILL_ROLLBACK: 'skill:rollback',
  SKILL_PROPOSALS: 'skill:proposals',
  SKILL_PROPOSAL_REVIEW: 'skill:proposal:review',
  SKILL_RELOAD_FILES: 'skill:reload-files',
  EVENT_SKILL_PROPOSAL: 'event:skill:proposal',

  // System
  ONBOARDING_STATUS: 'onboarding:status',
  ONBOARDING_COMPLETE: 'onboarding:complete',

  // Agent logs
  AGENT_LOG_LIST: 'agent:log:list',
  AGENT_LOG_NAMES: 'agent:log:names',
  AGENT_LOG_CLEAR: 'agent:log:clear',

  // Trace / Span
  TRACE_LIST: 'trace:list',
  TRACE_GET: 'trace:get',
  TRACE_EXPORT: 'trace:export',
  SPAN_DETAIL: 'span:detail',
  COST_ANALYSIS: 'cost:analysis',
  EVENT_TRACE_UPDATE: 'event:trace:update',
  EVENT_SPAN_UPDATE: 'event:span:update',

  // Agent Config Chat
  AGENT_CONFIG_CHAT_SESSION_CREATE: 'agent:config:chat:session:create',
  AGENT_CONFIG_CHAT_SEND: 'agent:config:chat:send',
  AGENT_CONFIG_CHAT_SESSION_DELETE: 'agent:config:chat:session:delete',

  // Real-time event push (main → renderer)
  EVENT_AGENT_ACTIVITY: 'event:agent:activity',
  EVENT_AGENT_LOG: 'event:agent:log',
  EVENT_CHANNEL_STATUS: 'event:channel:status',
  EVENT_DEBUG_MESSAGE: 'event:debug:message',
  EVENT_NOTIFICATION: 'event:notification',
  EVENT_TASK_PROGRESS: 'event:task:progress',
  EVENT_TOOL_PROGRESS: 'event:tool:progress',
  CHAT_EVENT: 'event:chat',
  EVENT_CONFIG_CHAT_MESSAGE: 'event:config:chat:message',
} as const
