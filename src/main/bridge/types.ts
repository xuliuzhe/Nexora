import type { SessionManager } from '../channel/SessionManager'
import type { ChannelManager } from '../channel/ChannelManager'
import type { CostTracker } from '../llm/CostTracker'
import type { ChatService } from '../chat/ChatService'

/** Repository interfaces — matches what createXRepo() returns */
export interface UserRepo {
  create(name: string, token: string): any
  getById(id: string): any
  getByToken(token: string): any
  list(): any[]
  count(): number
  updateAgentConfig(id: string, config: Record<string, unknown>): void
  delete(id: string): void
}

export interface UserChannelRepo {
  bind(userId: string, channelName: string, channelUserId: string, metadata?: string): any
  getByChannel(channelName: string, channelUserId: string): any
  getByUserId(userId: string): any[]
  unbind(id: string): void
}

export interface ConversationRepo {
  create(userId: string, title?: string): any
  getById(id: string): any
  getByUserId(userId: string): any[]
  getByWorkspace(workspaceId: string): any[]
  updateTitle(id: string, title: string): void
  archive(id: string): void
  delete(id: string): void
}

export interface MessageRepo {
  getByConversation(conversationId: string): any[]
  getRecent(conversationId: string, limit?: number): any[]
}

export interface MemoryRepo {
  getByUserId(userId: string, category?: string): any[]
  getByWorkspace(workspaceId: string, category?: string): any[]
  search(userId: string, query: string, limit?: number): any[]
  searchInWorkspace(workspaceId: string, query: string, limit?: number): any[]
  delete(id: string): void
  countByUser(userId: string): number
  countByWorkspace(workspaceId: string): number
}

export interface AgentConfigRepo {
  create(data: any): any
  getById(id: string): any
  getByUserId(userId: string): any[]
  getByWorkspace(workspaceId: string): any[]
  getGlobal(): any[]
  getTemplates(): any[]
  update(id: string, data: any): void
  delete(id: string): void
}

export interface AgentRepo {
  create(data: any): any
  getById(id: string): any
  getByName(name: string, workspaceId?: string): any
  listAll(workspaceId?: string): any[]
  listActive(workspaceId?: string): any[]
  update(id: string, data: any): void
  deleteById(id: string): void
}

export interface AgentSkillRepo {
  bind(agentId: string, skillId: string, priority?: number): void
  unbind(agentId: string, skillId: string): void
  listByAgent(agentId: string): any[]
  listBySkill(skillId: string): any[]
}

export interface TaskLogRepo {
  getByUserId(userId: string, limit?: number): any[]
  getByConversation(conversationId: string): any[]
  getToday(): any[]
  getByWorkspace(workspaceId: string, limit?: number): any[]
  getTodayByWorkspace(workspaceId: string): any[]
}

export interface WorkspaceRepo {
  create(userId: string, name: string, description?: string, isDefault?: boolean): any
  getById(id: string): any
  getByUserId(userId: string): any[]
  getDefaultForUser(userId: string): any
  update(id: string, data: Partial<{ name: string; description: string }>): void
  delete(id: string): { success: boolean; error?: string }
  getStats(workspaceId: string): { conversations: number; memories: number; tasks: number }
}

export interface BridgeDeps {
  user: UserRepo
  userChannel: UserChannelRepo
  conversation: ConversationRepo
  message: MessageRepo
  memory: MemoryRepo
  agentConfig: AgentConfigRepo
  agentRepo: AgentRepo
  agentSkillRepo: AgentSkillRepo
  taskLog: TaskLogRepo
  workspace: WorkspaceRepo
  sessionManager: SessionManager
  channelManager: ChannelManager
  costTracker: CostTracker
  chatService: ChatService
}
