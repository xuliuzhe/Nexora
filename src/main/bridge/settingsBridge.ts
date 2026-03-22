import { ipcMain } from 'electron'
import { IPC } from '../../shared/ipcChannels'
import type { BridgeDeps } from './types'
import { createChildLogger } from '../logger'

const log = createChildLogger('settings-bridge')

interface TestResult {
  success: boolean
  message: string
  latencyMs?: number
}

async function testEndpoint(
  apiKey: string,
  baseUrl: string,
  model: string,
  label: string
): Promise<TestResult> {
  if (!apiKey || !baseUrl) {
    return { success: false, message: `${label}: 请填写 API Key 和 Base URL` }
  }

  const url = `${baseUrl.replace(/\/$/, '')}/v1/chat/completions`
  const start = Date.now()

  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${apiKey}`
      },
      body: JSON.stringify({
        model: model || 'gpt-3.5-turbo',
        messages: [{ role: 'user', content: 'Hi' }],
        max_tokens: 5,
        temperature: 0
      }),
      signal: AbortSignal.timeout(15000)
    })

    const latencyMs = Date.now() - start

    if (!res.ok) {
      const body = await res.text().catch(() => '')
      return {
        success: false,
        message: `${label}: HTTP ${res.status} — ${body.slice(0, 200)}`,
        latencyMs
      }
    }

    const data = await res.json()
    if (data.choices?.[0]?.message?.content !== undefined) {
      return {
        success: true,
        message: `${label}: 连接成功 (${latencyMs}ms, model: ${data.model || model})`,
        latencyMs
      }
    }

    return { success: false, message: `${label}: 响应格式异常`, latencyMs }
  } catch (err: any) {
    const latencyMs = Date.now() - start
    if (err.name === 'TimeoutError' || err.name === 'AbortError') {
      return { success: false, message: `${label}: 连接超时 (15s)`, latencyMs }
    }
    return { success: false, message: `${label}: ${err.message}`, latencyMs }
  }
}

export function registerSettingsBridge(deps: BridgeDeps) {
  ipcMain.handle(IPC.SETTINGS_GET, async () => {
    // TODO: Persist settings to electron-store
    return { llm: {}, channels: [] }
  })

  ipcMain.handle(IPC.SETTINGS_UPDATE, async (_e, settings: any) => {
    // TODO: Persist settings
    return { success: true }
  })

  ipcMain.handle(IPC.SETTINGS_TEST_LLM, async (_e, config: any) => {
    log.info('Testing LLM connection')
    const results: TestResult[] = []

    // Test both endpoints in parallel
    const tasks: Promise<TestResult>[] = []

    if (config.executorApiKey && config.executorBaseUrl) {
      tasks.push(testEndpoint(
        config.executorApiKey, config.executorBaseUrl,
        config.executorModel || 'claude-3-5-sonnet-20241022', '执行模型'
      ))
    }
    if (config.routerApiKey && config.routerBaseUrl) {
      tasks.push(testEndpoint(
        config.routerApiKey, config.routerBaseUrl,
        config.routerModel || 'gpt-3.5-turbo', '路由模型'
      ))
    }

    if (tasks.length === 0) {
      return { success: false, message: '请至少填写一组 API Key 和 Base URL' }
    }

    results.push(...await Promise.all(tasks))
    log.info({ results }, 'LLM test results')

    const allSuccess = results.every(r => r.success)
    const message = results.map(r => r.message).join('\n')

    return { success: allSuccess, message }
  })

  ipcMain.handle(IPC.SETTINGS_TEST_CHANNEL, async (_e, config: any) => {
    // TODO: Test channel connection
    return { success: true, message: '渠道连接测试成功' }
  })
}
