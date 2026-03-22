import type { ToolExecutor, ToolContext, ToolResult } from '../types'
import type { ToolDefinition } from '../../llm/types'

const MAX_OUTPUT_LENGTH = 8000

export class HttpRequestTool implements ToolExecutor {
  readonly definition: ToolDefinition = {
    type: 'function',
    function: {
      name: 'http_request',
      description: '发送 HTTP 请求。可用于调用外部 API、获取网页内容等。',
      parameters: {
        type: 'object',
        properties: {
          url: { type: 'string', description: '请求 URL' },
          method: { type: 'string', enum: ['GET', 'POST', 'PUT', 'DELETE', 'PATCH'], description: '请求方法，默认 GET' },
          headers: { type: 'object', description: '请求头（可选）' },
          body: { type: 'string', description: '请求体（可选）' }
        },
        required: ['url']
      }
    }
  }

  async execute(args: Record<string, unknown>, context: ToolContext): Promise<ToolResult> {
    const url = String(args.url ?? '')
    const method = String(args.method ?? 'GET').toUpperCase()
    const headers = (args.headers as Record<string, string>) ?? {}
    const body = args.body != null ? String(args.body) : undefined
    const timeout = context.timeout ?? 30_000

    try {
      const controller = new AbortController()
      const timer = setTimeout(() => controller.abort(), timeout)

      const res = await fetch(url, {
        method,
        headers,
        body,
        signal: controller.signal
      })

      clearTimeout(timer)

      let text = await res.text()
      let truncated = false
      if (text.length > MAX_OUTPUT_LENGTH) {
        text = text.slice(0, MAX_OUTPUT_LENGTH) + '\n...[响应已截断]'
        truncated = true
      }

      const output = `HTTP ${res.status}\n\n${text}`
      return { success: res.ok, output, truncated }
    } catch (err: any) {
      if (err.name === 'AbortError') {
        return { success: false, output: `HTTP 请求超时 (${timeout / 1000}s): ${url}` }
      }
      return { success: false, output: `HTTP 请求失败: ${err.message}` }
    }
  }
}
