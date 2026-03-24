import { ipcMain } from 'electron'
import { IPC } from '../../shared/ipcChannels'
import type { SkillLoader } from '../skill/SkillLoader'
import type { createSkillRepo } from '../database/repositories/skillRepo'
import type { createSkillVersionRepo } from '../database/repositories/skillVersionRepo'
import type { createSkillProposalRepo } from '../database/repositories/skillProposalRepo'

interface SkillBridgeDeps {
  skillRepo: ReturnType<typeof createSkillRepo>
  skillVersionRepo: ReturnType<typeof createSkillVersionRepo>
  skillProposalRepo: ReturnType<typeof createSkillProposalRepo>
  skillLoader: SkillLoader
}

/** Serialize a string[] to JSON string for storage, or pass through if already string */
function serializeTags(value: string[] | string | undefined): string | undefined {
  if (value === undefined) return undefined
  if (Array.isArray(value)) return JSON.stringify(value)
  return value
}

export function registerSkillBridge(deps: SkillBridgeDeps): void {
  const { skillRepo, skillVersionRepo, skillProposalRepo, skillLoader } = deps

  // List and Get (compatible with old channel names)
  ipcMain.handle(IPC.SKILL_LIST, async () => skillRepo.listAll())
  ipcMain.handle(IPC.SKILL_GET, async (_e, id: string) => skillRepo.getById(id) ?? null)
  ipcMain.handle(IPC.SKILL_TOGGLE, async (_e, id: string, isActive: boolean) => {
    skillRepo.toggleActive(id, isActive)
  })

  // CRUD
  ipcMain.handle(IPC.SKILL_CREATE, async (_e, data: {
    name: string; displayName: string; description: string; content: string;
    tags?: string[]; workspaceId?: string; createdBy?: string
  }) => skillRepo.create({
    ...data,
    source: 'user',
    tags: serializeTags(data.tags),
  }))

  ipcMain.handle(IPC.SKILL_UPDATE, async (_e, id: string, data: {
    content?: string; displayName?: string; description?: string;
    tags?: string[]; changeNote?: string; autoApprove?: boolean
  }) => {
    if (data.content !== undefined) {
      skillRepo.updateContent(id, data.content, data.changeNote)
    }
    const { content: _c, changeNote: _n, autoApprove, tags, ...rest } = data
    const meta: Parameters<typeof skillRepo.update>[1] = { ...rest }
    if (tags !== undefined) meta.tags = serializeTags(tags)
    if (autoApprove !== undefined) meta.autoApprove = autoApprove ? 1 : 0
    if (Object.keys(meta).length > 0) {
      skillRepo.update(id, meta)
    }
    return skillRepo.getById(id)
  })

  ipcMain.handle(IPC.SKILL_DELETE, async (_e, id: string) => skillRepo.deleteById(id))

  // Version management
  ipcMain.handle(IPC.SKILL_VERSIONS, async (_e, skillId: string) => skillVersionRepo.listBySkill(skillId))

  ipcMain.handle(IPC.SKILL_ROLLBACK, async (_e, skillId: string, targetVersion: number) => {
    const versionRow = skillVersionRepo.getVersion(skillId, targetVersion)
    if (!versionRow) throw new Error(`Version ${targetVersion} not found`)
    skillRepo.updateContent(skillId, versionRow.content, `Rollback to v${targetVersion}`)
    return skillRepo.getById(skillId)
  })

  // Proposals
  ipcMain.handle(IPC.SKILL_PROPOSALS, async () => skillProposalRepo.listPending())

  ipcMain.handle(IPC.SKILL_PROPOSAL_REVIEW, async (_e, proposalId: string, action: 'approved' | 'rejected', reviewedBy: string) => {
    skillProposalRepo.review(proposalId, action, reviewedBy)
    if (action === 'approved') {
      const proposal = skillProposalRepo.getById(proposalId)!
      skillRepo.updateContent(proposal.skill_id, proposal.proposed_content, proposal.change_summary ?? 'Agent proposal approved')
    }
  })

  // File reload
  ipcMain.handle(IPC.SKILL_RELOAD_FILES, async () => {
    skillLoader.loadAll()
    const fileSkills = skillLoader.getAll()
    let synced = 0
    for (const skill of fileSkills) {
      const existing = skillRepo.getByNameAndWorkspace(skill.name)
      if (existing) {
        if (existing.content !== skill.content) {
          skillRepo.updateContent(existing.id, skill.content, 'File sync')
          synced++
        }
      } else {
        skillRepo.create({
          name: skill.name, displayName: skill.name,
          description: skill.description, content: skill.content,
          source: 'file', filePath: skill.skillFile,
          tags: JSON.stringify(skill.tags),
          allowedTools: JSON.stringify(skill.allowedTools),
          allowedAgents: JSON.stringify(skill.allowedAgents),
        })
        synced++
      }
    }
    return { total: fileSkills.length, synced }
  })
}
