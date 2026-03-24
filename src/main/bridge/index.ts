import { registerDashboardBridge } from './dashboardBridge'
import { registerUserBridge } from './userBridge'
import { registerAgentBridge } from './agentBridge'
import { registerConversationBridge } from './conversationBridge'
import { registerMemoryBridge } from './memoryBridge'
import { registerLogBridge } from './logBridge'
import { registerSettingsBridge } from './settingsBridge'
import { registerChannelBridge } from './channelBridge'
import { registerWorkspaceBridge } from './workspaceBridge'
import { registerChatBridge } from './chatBridge'
import { registerTopologyBridge } from './topologyBridge'
import { registerAgentLogBridge } from './agentLogBridge'
import type { BridgeDeps } from './types'

export { emitToRenderer } from './eventEmitter'
export { registerAgentEventRelay } from './agentEventRelay'
export type { AgentActivityEvent } from './agentEventRelay'
export type { BridgeDeps } from './types'

export function registerAllBridges(deps: BridgeDeps): void {
  registerDashboardBridge(deps)
  registerUserBridge(deps)
  registerAgentBridge(deps)
  registerConversationBridge(deps)
  registerMemoryBridge(deps)
  registerLogBridge(deps)
  registerSettingsBridge(deps)
  registerChannelBridge(deps)
  registerWorkspaceBridge(deps)
  registerChatBridge(deps)
  registerTopologyBridge()
  registerAgentLogBridge()
}
