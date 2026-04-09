import Anthropic from "@anthropic-ai/sdk"
import {
  listSkills,
  viewSkill,
  viewSkillReference,
  createSkill,
  updateSkill,
  deleteSkill,
  buildSkillsPromptBlock,
} from "./loader.js"

// ---------------------------------------------------------------------------
// Tool Definitions
// ---------------------------------------------------------------------------

export const SKILL_TOOLS: Anthropic.Tool[] = [
  {
    name: "skills_list",
    description:
      "List all available skills with name and description. " +
      "Returns a token-efficient index. Use skill_view to load full content.",
    input_schema: {
      type: "object" as const,
      properties: {},
      required: [],
    },
  },
  {
    name: "skill_view",
    description:
      "Load full content of a skill. Optionally load a reference file within the skill. " +
      "Use this when you need the detailed instructions for a specific skill.",
    input_schema: {
      type: "object" as const,
      properties: {
        name: {
          type: "string",
          description: "Skill name (from skills_list)",
        },
        ref_path: {
          type: "string",
          description:
            "Optional: path to a reference file (e.g., 'references/api.md')",
        },
      },
      required: ["name"],
    },
  },
  {
    name: "skill_manage",
    description:
      "Create, update, or delete skills. Use this to save new workflows you discovered, " +
      "update outdated skills, or remove obsolete ones.\n" +
      "Actions:\n" +
      "- create: provide name + content (full SKILL.md with frontmatter)\n" +
      "- patch: provide name + old_text + new_text (find and replace)\n" +
      "- delete: provide name only",
    input_schema: {
      type: "object" as const,
      properties: {
        action: {
          type: "string",
          enum: ["create", "patch", "delete"],
          description: "Action to perform",
        },
        name: {
          type: "string",
          description: "Skill name",
        },
        content: {
          type: "string",
          description: "Full SKILL.md content (for create action)",
        },
        category: {
          type: "string",
          description: "Category folder (for create action, default: custom)",
        },
        old_text: {
          type: "string",
          description: "Text to find (for patch action)",
        },
        new_text: {
          type: "string",
          description: "Replacement text (for patch action)",
        },
      },
      required: ["action", "name"],
    },
  },
]

// ---------------------------------------------------------------------------
// Tool Execution
// ---------------------------------------------------------------------------

export async function executeSkillTool(
  name: string,
  input: Record<string, unknown>,
): Promise<string> {
  switch (name) {
    case "skills_list": {
      const skills = await listSkills()
      if (skills.length === 0) {
        return "No skills available. Create one with skill_manage."
      }
      const lines = skills.map(
        (s) => `- ${s.name} (${s.category ?? "other"}): ${s.description}`,
      )
      return `Found ${skills.length} skills:\n${lines.join("\n")}`
    }

    case "skill_view": {
      const skillName = input.name as string
      const refPath = input.ref_path as string | undefined

      if (refPath) {
        const content = await viewSkillReference(skillName, refPath)
        if (!content) {
          return `Reference '${refPath}' not found in skill '${skillName}'`
        }
        return content
      }

      const skill = await viewSkill(skillName)
      if (!skill) {
        return `Skill '${skillName}' not found`
      }

      const refList =
        skill.references.length > 0
          ? `\n\nReferences available:\n${skill.references.map((r) => `- references/${r}`).join("\n")}`
          : ""

      return `# ${skill.name}\n\n${skill.content}${refList}`
    }

    case "skill_manage": {
      const action = input.action as string
      const skillName = input.name as string

      if (action === "create") {
        const content = input.content as string
        const category = (input.category as string) || "custom"
        if (!content) {
          return "Error: content is required for create action"
        }
        const result = await createSkill(skillName, content, category)
        return result.success
          ? result.message
          : `Error: ${result.error}`
      }

      if (action === "patch") {
        const oldText = input.old_text as string
        const newText = input.new_text as string
        if (!oldText || !newText) {
          return "Error: old_text and new_text are required for patch action"
        }
        const result = await updateSkill(skillName, oldText, newText)
        return result.success
          ? result.message
          : `Error: ${result.error}`
      }

      if (action === "delete") {
        const result = await deleteSkill(skillName)
        return result.success
          ? result.message
          : `Error: ${result.error}`
      }

      return `Unknown action: ${action}`
    }

    default:
      throw new Error(`Unknown skill tool: ${name}`)
  }
}

// Re-export for convenience
export { buildSkillsPromptBlock }
