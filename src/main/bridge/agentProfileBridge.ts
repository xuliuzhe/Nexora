/**
 * IPC Bridge for Agent Profile file system operations.
 */

import { ipcMain, shell } from 'electron'
import { IPC } from '../../shared/ipcChannels'
import { AgentProfileLoader } from '../agent/AgentProfileLoader'
import { AgentProfileSync } from '../agent/AgentProfileSync'
import { AgentProfileScaffolder } from '../agent/AgentProfileScaffolder'
import { AgentProfileWriter } from '../agent/AgentProfileWriter'
import type { ProfileDirectoryStatus } from '../agent/AgentProfileTypes'
import { createChildLogger } from '../logger'

const log = createChildLogger('agent-profile-bridge')

export interface AgentProfileBridgeDeps {
  profileLoader: AgentProfileLoader
  profileSync: AgentProfileSync
  profileScaffolder: AgentProfileScaffolder
  profileWriter: AgentProfileWriter
  agentRepo: {
    getByName(name: string, workspaceId?: string): any
    listAll(workspaceId?: string): any[]
  }
  skillRepo: {
    getById(id: string): any
  }
  agentSkillRepo: {
    listByAgent(agentId: string): any[]
  }
  rootPath: string
}

export function registerAgentProfileBridge(deps: AgentProfileBridgeDeps): void {
  const { profileLoader, profileSync, profileScaffolder, profileWriter, rootPath } = deps

  // 重新扫描文件并同步到 DB
  ipcMain.handle(IPC.AGENT_PROFILE_RELOAD, async () => {
    try {
      const profiles = profileLoader.loadAll()
      const result = profileSync.syncAll(profiles)
      log.info(result, 'Agent profiles reloaded and synced')
      return { success: true, ...result }
    } catch (err: any) {
      log.error({ err }, 'Failed to reload agent profiles')
      return { success: false, error: err.message }
    }
  })

  // 初始化目录结构（从内置层级）
  ipcMain.handle(IPC.AGENT_PROFILE_SCAFFOLD, async () => {
    try {
      profileScaffolder.scaffoldFromBuiltinHierarchy()
      // 生成后自动加载 & 同步
      const profiles = profileLoader.loadAll()
      const result = profileSync.syncAll(profiles)
      log.info('Agent profile directory scaffolded and synced')
      return { success: true, ...result }
    } catch (err: any) {
      log.error({ err }, 'Failed to scaffold agent profiles')
      return { success: false, error: err.message }
    }
  })

  // 导出单个 Agent 到文件
  ipcMain.handle(IPC.AGENT_PROFILE_EXPORT, async (_e, agentId: string) => {
    try {
      const agent = deps.agentRepo.listAll().find((a: any) => a.id === agentId)
      if (!agent) return { success: false, error: 'Agent not found' }

      const bindings = deps.agentSkillRepo.listByAgent(agentId)
      const skills = bindings.map((b: any) => deps.skillRepo.getById(b.skill_id)).filter(Boolean)

      const targetDir = require('path').join(rootPath, 'agents', agent.name)
      profileWriter.exportAgentToFile(agent, skills, targetDir)
      return { success: true, path: targetDir }
    } catch (err: any) {
      log.error({ err }, 'Failed to export agent')
      return { success: false, error: err.message }
    }
  })

  // 获取目录状态
  ipcMain.handle(IPC.AGENT_PROFILE_STATUS, async (): Promise<ProfileDirectoryStatus> => {
    return {
      initialized: profileScaffolder.isInitialized(),
      rootPath,
      agentCount: profileLoader.getAll().length,
      errors: profileLoader.getErrors(),
    }
  })

  // 在文件管理器中打开目录
  ipcMain.handle(IPC.AGENT_PROFILE_OPEN_DIR, async () => {
    try {
      await shell.openPath(rootPath)
      return { success: true }
    } catch (err: any) {
      return { success: false, error: err.message }
    }
  })
}
