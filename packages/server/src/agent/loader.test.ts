import { describe, test, expect, beforeEach, afterEach } from "bun:test"
import { mkdtemp, rm, mkdir, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { loadAgent, listAgents, loadAllAgents } from "./loader"

// 辅助：在 agentsDir 下创建 agent 目录结构
async function createAgentDir(
  agentsDir: string,
  dirName: string,
  opts: {
    yaml: string
    instructions?: string
    memory?: string
  },
) {
  const agentDir = join(agentsDir, dirName)
  await mkdir(agentDir, { recursive: true })
  await writeFile(join(agentDir, "agent.yaml"), opts.yaml, "utf-8")
  if (opts.instructions !== undefined) {
    await writeFile(join(agentDir, "AGENT.md"), opts.instructions, "utf-8")
  }
  if (opts.memory !== undefined) {
    await mkdir(join(agentDir, "memory"), { recursive: true })
    await writeFile(join(agentDir, "memory", "MEMORY.md"), opts.memory, "utf-8")
  }
}

describe("agent/loader", () => {
  let agentsDir: string

  beforeEach(async () => {
    agentsDir = await mkdtemp(join(tmpdir(), "nexora-loader-test-"))
  })

  afterEach(async () => {
    await rm(agentsDir, { recursive: true, force: true })
  })

  describe("loadAgent", () => {
    test("加载包含所有文件的 agent", async () => {
      await createAgentDir(agentsDir, "coder", {
        yaml: `name: coder\ndescription: 编程助手\nskills: [bash, file_read]\nmodel: standard\n`,
        instructions: "# Coder\n你是一个编程助手。",
        memory: "# Memory\n记住用户偏好 TypeScript。",
      })

      const agent = await loadAgent(agentsDir, "coder")
      expect(agent.dirName).toBe("coder")
      expect(agent.config.name).toBe("coder")
      expect(agent.config.description).toBe("编程助手")
      expect(agent.config.skills).toEqual(["bash", "file_read"])
      expect(agent.config.model).toBe("standard")
      expect(agent.instructions).toContain("你是一个编程助手")
      expect(agent.memory).toContain("TypeScript")
    })

    test("AGENT.md 不存在时 instructions 为空字符串", async () => {
      await createAgentDir(agentsDir, "minimal", {
        yaml: `name: minimal\ndescription: 最小 agent\nskills: []\nmodel: cheap\n`,
      })

      const agent = await loadAgent(agentsDir, "minimal")
      expect(agent.instructions).toBe("")
    })

    test("memory/MEMORY.md 不存在时 memory 为空字符串", async () => {
      await createAgentDir(agentsDir, "no-memory", {
        yaml: `name: no-memory\ndescription: 无记忆\nskills: []\nmodel: cheap\n`,
        instructions: "# No Memory Agent",
      })

      const agent = await loadAgent(agentsDir, "no-memory")
      expect(agent.memory).toBe("")
    })

    test("model 默认值为 cheap", async () => {
      await createAgentDir(agentsDir, "default-model", {
        yaml: `name: default-model\ndescription: 默认模型\nskills: []\n`,
      })

      const agent = await loadAgent(agentsDir, "default-model")
      expect(agent.config.model).toBe("cheap")
    })

    test("agent.yaml 格式非法时抛出错误", async () => {
      await createAgentDir(agentsDir, "bad-agent", {
        yaml: "not: valid: yaml: at: all:",
      })

      // Zod 校验失败（name 缺失）
      await expect(loadAgent(agentsDir, "bad-agent")).rejects.toThrow()
    })

    test("目录不存在时抛出错误", async () => {
      await expect(loadAgent(agentsDir, "nonexistent")).rejects.toThrow()
    })
  })

  describe("listAgents", () => {
    test("返回所有包含 agent.yaml 的子目录名", async () => {
      await createAgentDir(agentsDir, "alpha", {
        yaml: `name: alpha\ndescription: Alpha\nskills: []\n`,
      })
      await createAgentDir(agentsDir, "beta", {
        yaml: `name: beta\ndescription: Beta\nskills: []\n`,
      })

      const dirs = await listAgents(agentsDir)
      expect(dirs.sort()).toEqual(["alpha", "beta"])
    })

    test("跳过不包含 agent.yaml 的子目录", async () => {
      await mkdir(join(agentsDir, "empty-dir"), { recursive: true })
      await createAgentDir(agentsDir, "valid", {
        yaml: `name: valid\ndescription: Valid\nskills: []\n`,
      })

      const dirs = await listAgents(agentsDir)
      expect(dirs).toEqual(["valid"])
    })

    test("agentsDir 不存在时返回空数组", async () => {
      const nonexistent = join(agentsDir, "nonexistent-agents")
      const dirs = await listAgents(nonexistent)
      expect(dirs).toEqual([])
    })

    test("agentsDir 为空时返回空数组", async () => {
      const dirs = await listAgents(agentsDir)
      expect(dirs).toEqual([])
    })
  })

  describe("loadAllAgents", () => {
    test("加载所有 agent 并返回 Map", async () => {
      await createAgentDir(agentsDir, "agent-a", {
        yaml: `name: agent-a\ndescription: A\nskills: []\n`,
        instructions: "# A",
      })
      await createAgentDir(agentsDir, "agent-b", {
        yaml: `name: agent-b\ndescription: B\nskills: []\n`,
      })

      const map = await loadAllAgents(agentsDir)
      expect(map.size).toBe(2)
      expect(map.has("agent-a")).toBe(true)
      expect(map.has("agent-b")).toBe(true)
      expect(map.get("agent-a")!.instructions).toBe("# A")
    })

    test("格式非法的 agent 被跳过，不影响其他 agent 加载", async () => {
      await createAgentDir(agentsDir, "good", {
        yaml: `name: good\ndescription: Good\nskills: []\n`,
      })
      // 创建一个无 name 字段的非法 yaml
      const badDir = join(agentsDir, "bad")
      await mkdir(badDir, { recursive: true })
      await writeFile(join(badDir, "agent.yaml"), "description: no name\n", "utf-8")

      const map = await loadAllAgents(agentsDir)
      expect(map.size).toBe(1)
      expect(map.has("good")).toBe(true)
    })

    test("目录为空时返回空 Map", async () => {
      const map = await loadAllAgents(agentsDir)
      expect(map.size).toBe(0)
    })

    test("目录不存在时返回空 Map", async () => {
      const nonexistent = join(agentsDir, "no-agents")
      const map = await loadAllAgents(nonexistent)
      expect(map.size).toBe(0)
    })
  })
})
