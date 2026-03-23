import { app, BrowserWindow, Menu } from 'electron'
import path from 'path'

// Prevent EPIPE crash when stdout/stderr pipe is broken (common in Electron)
process.stdout?.on?.('error', (err: any) => { if (err.code !== 'EPIPE') throw err })
process.stderr?.on?.('error', (err: any) => { if (err.code !== 'EPIPE') throw err })

import { logger } from './logger'
import { DEFAULT_WINDOW_WIDTH, DEFAULT_WINDOW_HEIGHT } from '../shared/constants'
import { bootstrap, type AppConfig } from './bootstrap'
import { registerGracefulShutdown } from './shutdown'
import { createHealthCheckServer } from './server/healthCheck'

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
  return {
    dbPath: process.env.NEXORA_DB_PATH ?? path.join(app.getPath('userData'), 'nexora.db'),
    llm: {
      router: {
        provider: process.env.NEXORA_ROUTER_PROVIDER ?? 'codeplan',
        apiKeys: (process.env.NEXORA_ROUTER_API_KEYS ?? '').split(',').filter(Boolean),
        baseUrl: process.env.NEXORA_ROUTER_BASE_URL ?? 'http://localhost:8080',
        defaultModel: process.env.NEXORA_ROUTER_MODEL ?? 'gpt-3.5-turbo'
      },
      executor: {
        provider: process.env.NEXORA_EXECUTOR_PROVIDER ?? 'claude',
        apiKeys: (process.env.NEXORA_EXECUTOR_API_KEYS ?? '').split(',').filter(Boolean),
        baseUrl: process.env.NEXORA_EXECUTOR_BASE_URL ?? 'https://api.anthropic.com',
        defaultModel: process.env.NEXORA_EXECUTOR_MODEL ?? 'claude-3-5-sonnet-20241022'
      }
    },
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
