import { ipcMain } from 'electron'
import { IPC } from '../../shared/ipcChannels'
import type { SkillLoader } from '../skill/SkillLoader'
import type { SkillRepository } from '../skill/SkillRepository'

export function registerSkillBridge(
  skillLoader: SkillLoader,
  skillRepo: SkillRepository
): void {
  ipcMain.handle(IPC.SKILL_LIST, async () => {
    // Sync enabled state from DB, return all skills
    const configs = skillRepo.listConfigs()
    for (const config of configs) {
      skillLoader.setEnabled(config.name, config.enabled)
    }
    return skillLoader.getAll()
  })

  ipcMain.handle(IPC.SKILL_GET, async (_e, name: string) => {
    return skillLoader.getAll().find(s => s.name === name) ?? null
  })

  ipcMain.handle(IPC.SKILL_TOGGLE, async (_e, name: string, enabled: boolean, workspaceId?: string) => {
    skillRepo.setEnabled(name, enabled, workspaceId)
    skillLoader.setEnabled(name, enabled)
  })

  // SKILL_INSTALL and SKILL_UNINSTALL are stubs (Phase 4)
  ipcMain.handle(IPC.SKILL_INSTALL, async () => {
    return { success: false, error: 'Not implemented yet' }
  })

  ipcMain.handle(IPC.SKILL_UNINSTALL, async () => {
    return { success: false, error: 'Not implemented yet' }
  })
}
