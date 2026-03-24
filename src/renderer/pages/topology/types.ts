export type AgentStatus = 'idle' | 'working' | 'waiting' | 'collaborating' | 'error'

export interface AgentNodeData {
  name: string
  displayName: string
  layer: 'director' | 'manager' | 'worker'
  status: AgentStatus
  icon: string
  description: string
  capabilities: string[]
  tools: string[]
  skills: string[]
  managerName?: string   // for workers
  workerNames?: string[] // for managers
  currentTask?: string   // live task description from IPC events
}
