import { app, BrowserWindow, Menu } from 'electron'
import path from 'path'
import StoreModule from 'electron-store'

// Prevent EPIPE crash when stdout/stderr pipe is broken (common in Electron)
process.stdout?.on?.('error', (err: any) => { if (err.code !== 'EPIPE') throw err })
process.stderr?.on?.('error', (err: any) => { if (err.code !== 'EPIPE') throw err })

import { logger } from './logger'
import { DEFAULT_WINDOW_WIDTH, DEFAULT_WINDOW_HEIGHT } from '../shared/constants'
import { bootstrap, type AppConfig } from './bootstrap'
import { registerGracefulShutdown } from './shutdown'
import { createHealthCheckServer } from './server/healthCheck'
import type { LLMClientConfig } from './llm/types'

const Store = (StoreModule as any).default || StoreModule
const settingsStore = new Store({ name: 'nexora-settings' })

let mainWindow: BrowserWindow | null = null

function createWindow() {
  Menu.setApplicationMenu(null)

  mainWindow = new BrowserWindow({
    width: DEFAULT_WINDOW_WIDTH,
    height: DEFAULT_WINDOW_HEIGHT,
    webPreferences: {
      preload: path.join(__dirname, '../preload/preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  })

  if (process.env.ELECTRON_RENDERER_URL) {
    mainWindow.loadURL(process.env.ELECTRON_RENDERER_URL)
  } else {
    mainWindow.loadFile(path.join(__dirname, '../renderer/index.html'))
  }

  // 开发环境自动打开 DevTools
  if (process.env.NODE_ENV !== 'production') {
    mainWindow.webContents.openDevTools()
  }

  logger.info('Main window created')
}

function loadConfig(): AppConfig {
  // 从 electron-store 加载保存的设置，优先级高于环境变量
  const savedSettings = settingsStore.get('llm') as any || {}

  // 合并环境变量和保存的设置
  const routerConfig: Partial<LLMClientConfig> = {
    provider: (savedSettings.router?.provider || process.env.NEXORA_ROUTER_PROVIDER || 'codeplan') as any,
    apiKeys: savedSettings.router?.apiKeys ||
             (process.env.NEXORA_ROUTER_API_KEYS ? process.env.NEXORA_ROUTER_API_KEYS.split(',').filter(Boolean) : []),
    baseUrl: savedSettings.router?.baseUrl || process.env.NEXORA_ROUTER_BASE_URL || 'http://localhost:8080',
    defaultModel: savedSettings.router?.defaultModel || process.env.NEXORA_ROUTER_MODEL || 'gpt-3.5-turbo',
    apiFormat: savedSettings.router?.apiFormat || 'openai'
  }

  const executorConfig: Partial<LLMClientConfig> = {
    provider: (savedSettings.executor?.provider || process.env.NEXORA_EXECUTOR_PROVIDER || 'claude') as any,
    apiKeys: savedSettings.executor?.apiKeys ||
             (process.env.NEXORA_EXECUTOR_API_KEYS ? process.env.NEXORA_EXECUTOR_API_KEYS.split(',').filter(Boolean) : []),
    baseUrl: savedSettings.executor?.baseUrl || process.env.NEXORA_EXECUTOR_BASE_URL || 'https://api.anthropic.com',
    defaultModel: savedSettings.executor?.defaultModel || process.env.NEXORA_EXECUTOR_MODEL || 'claude-3-5-sonnet-20241022',
    apiFormat: savedSettings.executor?.apiFormat || 'claude'
  }

  logger.info({
    router: { provider: routerConfig.provider, hasKey: !!routerConfig.apiKeys?.[0] },
    executor: { provider: executorConfig.provider, hasKey: !!executorConfig.apiKeys?.[0] }
  }, 'Loading LLM config (before resolution)')

  return {
    dbPath: process.env.NEXORA_DB_PATH ?? path.join(app.getPath('userData'), 'nexora.db'),
    agentWorkspacePath: (settingsStore.get('agentWorkspacePath') as string) ||
      process.env.NEXORA_AGENT_WORKSPACE_PATH ||
      path.join(app.getPath('userData'), 'agent-workspace'),
    llm: { router: routerConfig, executor: executorConfig },
    channels: [
      {
        name: 'feishu',
        enabled: process.env.NEXORA_FEISHU_ENABLED === 'true',
        config: {
          appId: process.env.NEXORA_FEISHU_APP_ID ?? '',
          appSecret: process.env.NEXORA_FEISHU_APP_SECRET ?? '',
          verificationToken: process.env.NEXORA_FEISHU_VERIFICATION_TOKEN ?? '',
          encryptKey: process.env.NEXORA_FEISHU_ENCRYPT_KEY ?? ''
        }
      }
    ],
    workerPoolSize: parseInt(process.env.NEXORA_WORKER_POOL_SIZE ?? '3', 10)
  }
}

app.whenReady().then(async () => {
  createWindow()

  try {
    const config = loadConfig()
    const appState = await bootstrap(config)
    registerGracefulShutdown(appState)
    createHealthCheckServer(appState)
  } catch (err) {
    logger.error({ err }, 'Bootstrap failed')
  }
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})

app.on('activate', () => {
  if (BrowserWindow.getAllWindows().length === 0) createWindow()
})
