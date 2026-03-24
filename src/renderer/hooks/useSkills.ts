import { useCallback } from 'react'
import { useIpc } from './useIpc'
import { IPC } from '../../shared/ipcChannels'

export function useSkillList() {
  return useIpc<any[]>(IPC.SKILL_LIST)
}

export function useSkill(id: string | undefined) {
  return useIpc<any>(id ? IPC.SKILL_GET : (null as any), id)
}

export function useSkillVersions(skillId: string | undefined) {
  return useIpc<any[]>(skillId ? IPC.SKILL_VERSIONS : (null as any), skillId)
}

export function useSkillProposals() {
  return useIpc<any[]>(IPC.SKILL_PROPOSALS)
}

export function useSkillActions() {
  const createSkill = useCallback(async (data: any) => {
    return window.electronAPI.invoke(IPC.SKILL_CREATE, data)
  }, [])
  const updateSkill = useCallback(async (id: string, data: any) => {
    return window.electronAPI.invoke(IPC.SKILL_UPDATE, id, data)
  }, [])
  const deleteSkill = useCallback(async (id: string) => {
    return window.electronAPI.invoke(IPC.SKILL_DELETE, id)
  }, [])
  const toggleSkill = useCallback(async (id: string, isActive: boolean) => {
    return window.electronAPI.invoke(IPC.SKILL_TOGGLE, id, isActive)
  }, [])
  const rollbackSkill = useCallback(async (skillId: string, version: number) => {
    return window.electronAPI.invoke(IPC.SKILL_ROLLBACK, skillId, version)
  }, [])
  const reviewProposal = useCallback(async (proposalId: string, action: string, reviewedBy: string) => {
    return window.electronAPI.invoke(IPC.SKILL_PROPOSAL_REVIEW, proposalId, action, reviewedBy)
  }, [])
  const reloadFiles = useCallback(async () => {
    return window.electronAPI.invoke(IPC.SKILL_RELOAD_FILES)
  }, [])
  return { createSkill, updateSkill, deleteSkill, toggleSkill, rollbackSkill, reviewProposal, reloadFiles }
}
