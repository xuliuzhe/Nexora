import type { ToolExecutor, ToolContext, ToolResult } from '../types'
import type { ToolDefinition } from '../../llm/types'
import type { createSkillRepo } from '../../database/repositories/skillRepo'
import type { createSkillProposalRepo } from '../../database/repositories/skillProposalRepo'

export class ProposeSkillUpdateTool implements ToolExecutor {
  readonly definition: ToolDefinition = {
    type: 'function',
    function: {
      name: 'propose_skill_update',
      description: '当你发现当前 Skill 的内容可以改进时，提交更新提案。',
      parameters: {
        type: 'object',
        properties: {
          skill_name: { type: 'string', description: '要更新的 Skill 名称' },
          proposed_content: { type: 'string', description: '改进后的完整 Markdown 内容' },
          change_summary: { type: 'string', description: '变更说明' },
        },
        required: ['skill_name', 'proposed_content', 'change_summary'],
      },
    },
  }

  constructor(
    private skillRepo: ReturnType<typeof createSkillRepo>,
    private proposalRepo: ReturnType<typeof createSkillProposalRepo>,
  ) {}

  async execute(args: Record<string, unknown>, _context: ToolContext): Promise<ToolResult> {
    const skillName = String(args.skill_name ?? '')
    const proposedContent = String(args.proposed_content ?? '')
    const changeSummary = String(args.change_summary ?? '')
    const agentName = String(args.agent_name ?? 'unknown')

    const skill = this.skillRepo.getByNameAndWorkspace(skillName)
    if (!skill) return { success: false, output: `未找到名为 "${skillName}" 的 Skill` }

    if (skill.auto_approve) {
      this.skillRepo.updateContent(skill.id, proposedContent, `[${agentName}] ${changeSummary}`)
      return { success: true, output: `Skill "${skillName}" 已自动更新至 v${skill.version + 1}。` }
    }

    this.proposalRepo.create({
      skillId: skill.id, proposedBy: agentName,
      currentContent: skill.content, proposedContent, changeSummary,
    })
    return { success: true, output: `已提交 Skill "${skillName}" 的更新提案（待审核）。` }
  }
}
