import { ipcMain } from 'electron'
import { IPC } from '../../shared/ipcChannels'
import type { BridgeDeps } from './types'

export function registerAgentBridge(deps: BridgeDeps) {
  ipcMain.handle(IPC.AGENT_LIST, async () => deps.agentRepo.listAll())

  ipcMain.handle(IPC.AGENT_CONFIG_GET, async (_e, id: string) => deps.agentRepo.getById(id))

  ipcMain.handle(IPC.AGENT_CONFIG_CREATE, async (_e, data: any) => deps.agentRepo.create(data))

  ipcMain.handle(IPC.AGENT_CONFIG_UPDATE, async (_e, id: string, data: any) => {
    deps.agentRepo.update(id, data)
    return { success: true }
  })

  ipcMain.handle(IPC.AGENT_CONFIG_DELETE, async (_e, id: string) => {
    deps.agentRepo.deleteById(id)
    return { success: true }
  })

  ipcMain.handle(IPC.AGENT_TEMPLATE_LIST, async () =>
    deps.agentRepo.listAll().filter((a: any) => a.is_template === 1)
  )

  ipcMain.handle(IPC.AGENT_SKILLS_BIND, async (_e, agentId: string, skillId: string, priority?: number) => {
    deps.agentSkillRepo.bind(agentId, skillId, priority ?? 0)
  })

  ipcMain.handle(IPC.AGENT_SKILLS_UNBIND, async (_e, agentId: string, skillId: string) => {
    deps.agentSkillRepo.unbind(agentId, skillId)
  })

  ipcMain.handle(IPC.AGENT_SKILLS_LIST, async (_e, agentId: string) => {
    return deps.agentSkillRepo.listByAgent(agentId)
  })
}
