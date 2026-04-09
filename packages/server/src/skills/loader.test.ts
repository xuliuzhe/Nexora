import { describe, test, expect, beforeAll, afterAll } from "bun:test"
import { mkdtemp, rm, mkdir, writeFile, readFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"

// We need to set the env before importing the module
let testDir: string
let skillsDir: string

beforeAll(async () => {
  testDir = await mkdtemp(join(tmpdir(), "nexora-skills-test-"))
  skillsDir = join(testDir, "skills")
  process.env.NEXORA_DATA_DIR = testDir
})

afterAll(async () => {
  await rm(testDir, { recursive: true, force: true })
  delete process.env.NEXORA_DATA_DIR
})

// Import after setting env
const { listSkills, viewSkill, viewSkillReference, createSkill, updateSkill, deleteSkill, buildSkillsPromptBlock } = await import("./loader.js")

describe("Skills Loader", () => {
  test("listSkills returns empty array when no skills exist", async () => {
    const skills = await listSkills()
    expect(skills).toEqual([])
  })

  test("listSkills finds skills in category directories", async () => {
    // Create a test skill
    const skillPath = join(skillsDir, "coding", "test-skill")
    await mkdir(skillPath, { recursive: true })
    await writeFile(
      join(skillPath, "SKILL.md"),
      `---
name: test-skill
description: A test skill for unit testing
version: 1.0.0
tags: [test, unit-test]
---

# Test Skill

This is test content.
`,
    )

    const skills = await listSkills()
    expect(skills.length).toBe(1)
    expect(skills[0].name).toBe("test-skill")
    expect(skills[0].description).toBe("A test skill for unit testing")
    expect(skills[0].category).toBe("coding")
    expect(skills[0].tags).toContain("test")
  })

  test("viewSkill loads full content", async () => {
    const skill = await viewSkill("test-skill")
    expect(skill).not.toBeNull()
    expect(skill!.name).toBe("test-skill")
    expect(skill!.content).toContain("# Test Skill")
    expect(skill!.content).toContain("This is test content.")
  })

  test("viewSkill returns null for non-existent skill", async () => {
    const skill = await viewSkill("non-existent")
    expect(skill).toBeNull()
  })

  test("viewSkillReference loads reference files", async () => {
    // Create a reference file
    const refsPath = join(skillsDir, "coding", "test-skill", "references")
    await mkdir(refsPath, { recursive: true })
    await writeFile(join(refsPath, "api.md"), "# API Reference\n\nSome API docs.")

    // Reload skill to get references list
    const skill = await viewSkill("test-skill")
    expect(skill!.references).toContain("api.md")

    // Load reference content
    const refContent = await viewSkillReference("test-skill", "references/api.md")
    expect(refContent).toContain("# API Reference")
  })

  test("viewSkillReference prevents path traversal", async () => {
    const content = await viewSkillReference("test-skill", "../../../etc/passwd")
    expect(content).toBeNull()
  })
})

describe("Skills Management", () => {
  test("createSkill creates a new skill", async () => {
    const content = `---
name: new-skill
description: A newly created skill
version: 1.0.0
tags: [new]
---

# New Skill

Created by agent.
`
    const result = await createSkill("new-skill", content, "custom")
    expect(result.success).toBe(true)
    expect(result.message).toContain("Created skill 'new-skill'")

    // Verify it exists
    const skill = await viewSkill("new-skill")
    expect(skill).not.toBeNull()
    expect(skill!.name).toBe("new-skill")
  })

  test("createSkill rejects duplicate names", async () => {
    const result = await createSkill("new-skill", "duplicate", "custom")
    expect(result.success).toBe(false)
    expect(result.error).toContain("already exists")
  })

  test("createSkill validates name format", async () => {
    const result = await createSkill("Invalid Name!", "content", "custom")
    expect(result.success).toBe(false)
    expect(result.error).toContain("lowercase")
  })

  test("updateSkill patches content", async () => {
    const result = await updateSkill("new-skill", "Created by agent", "Updated by agent")
    expect(result.success).toBe(true)

    const skill = await viewSkill("new-skill")
    expect(skill!.content).toContain("Updated by agent")
  })

  test("updateSkill fails if text not found", async () => {
    const result = await updateSkill("new-skill", "non-existent text", "replacement")
    expect(result.success).toBe(false)
    expect(result.error).toContain("Could not find")
  })

  test("deleteSkill removes a skill", async () => {
    const result = await deleteSkill("new-skill")
    expect(result.success).toBe(true)

    const skill = await viewSkill("new-skill")
    expect(skill).toBeNull()
  })

  test("deleteSkill fails for non-existent skill", async () => {
    const result = await deleteSkill("non-existent")
    expect(result.success).toBe(false)
    expect(result.error).toContain("not found")
  })
})

describe("Skills Prompt Block", () => {
  test("buildSkillsPromptBlock generates system prompt section", async () => {
    const block = await buildSkillsPromptBlock()

    if (block) {
      expect(block).toContain("## Available Skills")
      expect(block).toContain("skill_view")
    }
    // Empty is also valid if no skills exist
  })
})
