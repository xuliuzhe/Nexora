import { readdir, readFile } from "node:fs/promises"
import { join, resolve } from "node:path"
import { parse as parseYaml } from "yaml"
import { AgentConfigSchema } from "@nexora/shared"
import type { AgentConfig } from "@nexora/shared"

export interface LoadedAgent {
  dirName: string
  config: AgentConfig
  instructions: string // AGENT.md content
  memory: string // memory/MEMORY.md content
  memoryDir: string // absolute path to memory/ directory
}

/**
 * 从单个 Agent 目录加载 agent.yaml + AGENT.md + memory/MEMORY.md。
 * 目录结构：agents/{dirName}/agent.yaml
 *                            AGENT.md
 *                            memory/MEMORY.md
 */
export async function loadAgent(agentsDir: string, dirName: string): Promise<LoadedAgent> {
  const agentDir = join(agentsDir, dirName)

  // 读取并解析 agent.yaml
  const yamlPath = join(agentDir, "agent.yaml")
  const rawYaml = await readFile(yamlPath, "utf-8")
  const parsed = parseYaml(rawYaml)
  const config = AgentConfigSchema.parse(parsed)

  // 读取 AGENT.md（不存在时返回空字符串）
  let instructions = ""
  try {
    instructions = await readFile(join(agentDir, "AGENT.md"), "utf-8")
  } catch {
    // 文件不存在，使用空字符串
  }

  // 读取 memory/MEMORY.md（不存在时返回空字符串）
  let memory = ""
  try {
    memory = await readFile(join(agentDir, "memory", "MEMORY.md"), "utf-8")
  } catch {
    // 文件不存在，使用空字符串
  }

  return { dirName, config, instructions, memory, memoryDir: resolve(agentDir, "memory") }
}

/**
 * 列出 agentsDir 下所有子目录名称（即 agent 目录名）。
 * 仅返回包含 agent.yaml 的子目录。
 */
export async function listAgents(agentsDir: string): Promise<string[]> {
  let entries: string[]
  try {
    entries = await readdir(agentsDir, { withFileTypes: true })
      .then((dirents) => dirents.filter((d) => d.isDirectory()).map((d) => d.name))
  } catch (err: unknown) {
    if (err instanceof Error && (err as NodeJS.ErrnoException).code === "ENOENT") {
      return []
    }
    throw err
  }

  // 仅保留包含 agent.yaml 的子目录
  const valid: string[] = []
  for (const name of entries) {
    try {
      await readFile(join(agentsDir, name, "agent.yaml"), "utf-8")
      valid.push(name)
    } catch {
      // 跳过不含 agent.yaml 的目录
    }
  }
  return valid
}

/**
 * 加载 agentsDir 下所有 Agent，返回 dirName → LoadedAgent 的 Map。
 * 单个 Agent 加载失败时输出警告并跳过，不抛出错误。
 */
export async function loadAllAgents(agentsDir: string): Promise<Map<string, LoadedAgent>> {
  const dirNames = await listAgents(agentsDir)
  const result = new Map<string, LoadedAgent>()

  for (const dirName of dirNames) {
    try {
      const agent = await loadAgent(agentsDir, dirName)
      result.set(dirName, agent)
      console.log(`[agent-loader] 已加载 Agent: ${agent.config.name} (${dirName})`)
    } catch (err) {
      console.error(`[agent-loader] 加载 ${dirName} 失败:`, err)
    }
  }

  return result
}
