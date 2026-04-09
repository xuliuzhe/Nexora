import { readFile, writeFile, mkdir } from "node:fs/promises"
import { join, dirname } from "node:path"
import { existsSync } from "node:fs"

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface FeishuBotConfig {
  appSecret: string
  name?: string // 机器人名称（便于识别）
}

export interface FeishuBotsConfig {
  [appId: string]: FeishuBotConfig
}

// ---------------------------------------------------------------------------
// Config file path
// ---------------------------------------------------------------------------

function getConfigPath(): string {
  // 优先使用环境变量指定的路径
  if (process.env.NEXORA_FEISHU_CONFIG) {
    return process.env.NEXORA_FEISHU_CONFIG
  }
  // 默认在 .nexora 目录下
  return join(process.cwd(), ".nexora", "feishu-bots.json")
}

// ---------------------------------------------------------------------------
// Load & Save
// ---------------------------------------------------------------------------

let cachedConfig: FeishuBotsConfig | null = null

export async function loadFeishuBots(): Promise<FeishuBotsConfig> {
  if (cachedConfig) return cachedConfig

  const configPath = getConfigPath()
  if (!existsSync(configPath)) {
    cachedConfig = {}
    return cachedConfig
  }

  try {
    const content = await readFile(configPath, "utf-8")
    cachedConfig = JSON.parse(content) as FeishuBotsConfig
    return cachedConfig
  } catch (err) {
    console.error(`[feishu] Failed to load config from ${configPath}:`, err)
    cachedConfig = {}
    return cachedConfig
  }
}

export async function saveFeishuBots(config: FeishuBotsConfig): Promise<void> {
  const configPath = getConfigPath()
  await mkdir(dirname(configPath), { recursive: true })
  await writeFile(configPath, JSON.stringify(config, null, 2), "utf-8")
  cachedConfig = config
}

// ---------------------------------------------------------------------------
// CRUD operations
// ---------------------------------------------------------------------------

export async function getFeishuBot(appId: string): Promise<FeishuBotConfig | null> {
  const config = await loadFeishuBots()
  return config[appId] ?? null
}

export async function listFeishuBots(): Promise<Array<{ appId: string } & FeishuBotConfig>> {
  const config = await loadFeishuBots()
  return Object.entries(config).map(([appId, bot]) => ({ appId, ...bot }))
}

export async function addFeishuBot(
  appId: string,
  appSecret: string,
  name?: string,
): Promise<void> {
  const config = await loadFeishuBots()
  config[appId] = { appSecret, name }
  await saveFeishuBots(config)
}

export async function removeFeishuBot(appId: string): Promise<boolean> {
  const config = await loadFeishuBots()
  if (!config[appId]) return false
  delete config[appId]
  await saveFeishuBots(config)
  return true
}

export function clearCache(): void {
  cachedConfig = null
}
