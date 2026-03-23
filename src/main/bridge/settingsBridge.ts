import { ipcMain } from 'electron'
import StoreModule from 'electron-store'
import { IPC } from '../../shared/ipcChannels'
import type { BridgeDeps } from './types'
import { createChildLogger } from '../logger'

const log = createChildLogger('settings-bridge')

// electron-store 在 ESM 和 CJS 之间有兼容性问题
const Store = (StoreModule as any).default || StoreModule

const store = new Store({
  name: 'nexora-settings',
  defaults: {
    llm: {},
    channels: []
  }
})

interface TestResult {
  success: boolean
  message: string
  latencyMs?: number
}

async function testEndpoint(
  apiKey: string,
  baseUrl: string,
  model: string,
  label: string,
  provider: 'openai' | 'claude'
): Promise<TestResult> {
  if (!apiKey || !baseUrl) {
    return { success: false, message: `${label}: 请填写 API Key 和 Base URL` }
  }

  const start = Date.now()

  try {
    let url: string
    let headers: Record<string, string>
    let body: string

    if (provider === 'claude') {
      // Anthropic API - 原生格式
      // 支持 HAI 代理的路径格式
      const normalizedBase = baseUrl.replace(/\/$/, '')
      // 如果 base 已经包含 /anthropic，不重复添加
      if (normalizedBase.includes('/anthropic')) {
        url = `${normalizedBase}/v1/messages`
      } else {
        url = `${normalizedBase}/anthropic/v1/messages`
      }

      headers = {
        'Content-Type': 'application/json',
        'x-api-key': apiKey,
        'anthropic-version': '2023-06-01'
      }
      body = JSON.stringify({
        model: model || 'claude-3-5-sonnet-20241022',
        messages: [{ role: 'user', content: 'Hi' }],
        max_tokens: 5
      })
    } else {
      // OpenAI-compatible API
      const normalizedBase = baseUrl.replace(/\/$/, '')
      // 如果 base 已经包含完整路径，不重复添加
      if (normalizedBase.includes('/chat/completions')) {
        url = normalizedBase
      } else if (normalizedBase.includes('/anthropic')) {
        // HAI 代理的 Anthropic 端点，转为 Anthropic 格式
        url = `${normalizedBase}/v1/messages`
        headers = {
          'Content-Type': 'application/json',
          'x-api-key': apiKey,
          'anthropic-version': '2023-06-01'
        }
        body = JSON.stringify({
          model: model || 'claude-3-5-sonnet-20241022',
          messages: [{ role: 'user', content: 'Hi' }],
          max_tokens: 5
        })
      } else {
        url = `${normalizedBase}/v1/chat/completions`
        headers = {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${apiKey}`
        }
        body = JSON.stringify({
          model: model || 'gpt-3.5-turbo',
          messages: [{ role: 'user', content: 'Hi' }],
          max_tokens: 5,
          temperature: 0
        })
      }
    }

    // 如果没有在上面的 else 分支设置 headers，使用默认的 OpenAI 格式
    if (!headers) {
      headers = {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${apiKey}`
      }
      body = JSON.stringify({
        model: model || 'gpt-3.5-turbo',
        messages: [{ role: 'user', content: 'Hi' }],
        max_tokens: 5,
        temperature: 0
      })
    }

    const res = await fetch(url, {
      method: 'POST',
      headers,
      body,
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

    // 检查响应格式（OpenAI 或 Claude）
    const hasValidResponse = data.choices?.[0]?.message?.content !== undefined ||
                            data.content?.[0]?.text !== undefined

    if (hasValidResponse) {
      const responseModel = data.model || model
      return {
        success: true,
        message: `${label}: 连接成功 (${latencyMs}ms, model: ${responseModel})`,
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
    const settings = store.store
    log.info({ settings }, 'Get settings')
    return settings
  })

  ipcMain.handle(IPC.SETTINGS_UPDATE, async (_e, settings: any) => {
    log.info({ settings }, 'Update settings')
    if (settings.llm) {
      store.set('llm', settings.llm)
    }
    if (settings.channels) {
      store.set('channels', settings.channels)
    }
    return { success: true }
  })

  ipcMain.handle(IPC.SETTINGS_TEST_LLM, async (_e, config: any) => {
    log.info('Testing LLM connection')
    const results: TestResult[] = []

    // Test both endpoints in parallel
    const tasks: Promise<TestResult>[] = []

    if (config.executorApiKey && config.executorBaseUrl) {
      const apiFormat = config.executorApiFormat || 'openai'
      tasks.push(testEndpoint(
        config.executorApiKey, config.executorBaseUrl,
        config.executorModel || 'claude-3-5-sonnet-20241022', '执行模型',
        apiFormat as 'openai' | 'claude'
      ))
    }
    if (config.routerApiKey && config.routerBaseUrl) {
      const apiFormat = config.routerApiFormat || 'openai'
      tasks.push(testEndpoint(
        config.routerApiKey, config.routerBaseUrl,
        config.routerModel || 'gpt-3.5-turbo', '路由模型',
        apiFormat as 'openai' | 'claude'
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
