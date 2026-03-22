# Phase 2: LLM 客户端层

## Chunk 2: LLM 统一接口 + 成本追踪

---

### Task 2.1: 统一 LLM 接口 + 流式回退

> **OpenClaw 调研整合：** 借鉴流式回退模式 — stream 失败自动降级非流式

**Files:**
- Create: `src/main/llm/types.ts`
- Create: `src/main/llm/RotatingClient.ts`
- Create: `src/main/llm/ClaudeClient.ts`
- Create: `src/main/llm/CodePlanClient.ts`
- Create: `src/main/llm/ClientFactory.ts`
- Create: `src/main/llm/CostTracker.ts`
- Create: `src/main/llm/index.ts`
- Test: `tests/unit/llm/`

- [ ] **Step 1: 定义统一类型（含 token 用量追踪）**

```typescript
// src/main/llm/types.ts
export interface LLMMessage {
  role: 'system' | 'user' | 'assistant'
  content: string
}

export interface LLMRequest {
  messages: LLMMessage[]
  model?: string
  temperature?: number
  maxTokens?: number
  stream?: boolean
  abortSignal?: AbortSignal  // 架构师建议：取消机制
}

export interface LLMResponse {
  content: string
  model: string
  usage: TokenUsage
  finishReason: string
}

export interface TokenUsage {
  promptTokens: number
  completionTokens: number
}

export interface LLMStreamChunk {
  content: string
  done: boolean
}

export interface LLMClient {
  readonly provider: string
  chat(request: LLMRequest): Promise<LLMResponse>
  chatStream(request: LLMRequest): AsyncIterable<LLMStreamChunk>
}

export interface LLMClientConfig {
  provider: 'claude' | 'codeplan'
  apiKeys: string[]
  baseUrl: string
  defaultModel: string
  maxRetries?: number
  retryDelay?: number
}
```

- [ ] **Step 2: 实现 RotatingClient 基类（含流式回退）**

```typescript
// src/main/llm/RotatingClient.ts
import type { LLMClientConfig, LLMRequest, LLMResponse, LLMStreamChunk, LLMClient } from './types'
import { createChildLogger } from '../logger'

const log = createChildLogger('llm')

export abstract class RotatingClient implements LLMClient {
  abstract readonly provider: string
  protected keys: string[]
  protected currentKeyIndex = 0
  protected maxRetries: number
  protected retryDelay: number
  protected baseUrl: string
  protected defaultModel: string

  constructor(config: LLMClientConfig) {
    this.keys = config.apiKeys
    this.maxRetries = config.maxRetries ?? 3
    this.retryDelay = config.retryDelay ?? 1000
    this.baseUrl = config.baseUrl.replace(/\/$/, '')
    this.defaultModel = config.defaultModel
  }

  protected getKey(): string {
    return this.keys[this.currentKeyIndex % this.keys.length]
  }

  protected rotateKey(): void {
    this.currentKeyIndex = (this.currentKeyIndex + 1) % this.keys.length
    log.debug({ keyIndex: this.currentKeyIndex }, 'Rotated API key')
  }

  protected async withRetry<T>(fn: () => Promise<T>): Promise<T> {
    let lastError: Error | null = null
    for (let attempt = 0; attempt <= this.maxRetries; attempt++) {
      try {
        return await fn()
      } catch (err: any) {
        lastError = err
        const status = err?.status ?? err?.statusCode ?? 0
        if (![401, 429, 503].includes(status) && status < 500) throw err
        log.warn({ attempt, status, provider: this.provider }, 'LLM request failed, retrying')
        this.rotateKey()
        if (attempt < this.maxRetries) {
          await new Promise(r => setTimeout(r, this.retryDelay * (attempt + 1)))
        }
      }
    }
    throw lastError
  }

  abstract chat(request: LLMRequest): Promise<LLMResponse>
  abstract chatStream(request: LLMRequest): AsyncIterable<LLMStreamChunk>

  /**
   * 流式回退模式（OpenClaw 调研建议）
   * stream 失败时自动降级到非流式
   */
  async *chatStreamWithFallback(request: LLMRequest): AsyncIterable<LLMStreamChunk> {
    try {
      yield* this.chatStream(request)
    } catch (streamErr) {
      log.warn({ err: streamErr, provider: this.provider }, 'Stream failed, falling back to non-stream')
      const response = await this.chat({ ...request, stream: false })
      yield { content: response.content, done: true }
    }
  }
}
```

- [ ] **Step 3: 实现 ClaudeClient**

```typescript
// src/main/llm/ClaudeClient.ts
import type { LLMRequest, LLMResponse, LLMStreamChunk, LLMClientConfig } from './types'
import { RotatingClient } from './RotatingClient'

export class ClaudeClient extends RotatingClient {
  readonly provider = 'claude'

  constructor(config: LLMClientConfig) {
    super(config)
  }

  async chat(request: LLMRequest): Promise<LLMResponse> {
    return this.withRetry(async () => {
      const res = await fetch(`${this.baseUrl}/v1/chat/completions`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${this.getKey()}`
        },
        body: JSON.stringify({
          model: request.model ?? this.defaultModel,
          messages: request.messages,
          temperature: request.temperature ?? 0.7,
          max_tokens: request.maxTokens ?? 4096,
          stream: false
        }),
        signal: request.abortSignal  // 支持取消
      })
      if (!res.ok) {
        const err: any = new Error(`Claude API error: ${res.status}`)
        err.status = res.status
        throw err
      }
      const data = await res.json() as any
      return {
        content: data.choices[0].message.content,
        model: data.model,
        usage: {
          promptTokens: data.usage?.prompt_tokens ?? 0,
          completionTokens: data.usage?.completion_tokens ?? 0
        },
        finishReason: data.choices[0].finish_reason
      }
    })
  }

  async *chatStream(request: LLMRequest): AsyncIterable<LLMStreamChunk> {
    const res = await fetch(`${this.baseUrl}/v1/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${this.getKey()}`
      },
      body: JSON.stringify({
        model: request.model ?? this.defaultModel,
        messages: request.messages,
        temperature: request.temperature ?? 0.7,
        max_tokens: request.maxTokens ?? 4096,
        stream: true
      }),
      signal: request.abortSignal
    })
    if (!res.ok || !res.body) throw new Error(`Claude stream error: ${res.status}`)

    const reader = res.body.getReader()
    const decoder = new TextDecoder()
    let buffer = ''

    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      buffer += decoder.decode(value, { stream: true })
      const lines = buffer.split('\n')
      buffer = lines.pop() ?? ''
      for (const line of lines) {
        if (!line.startsWith('data: ')) continue
        const payload = line.slice(6).trim()
        if (payload === '[DONE]') { yield { content: '', done: true }; return }
        const chunk = JSON.parse(payload)
        const content = chunk.choices?.[0]?.delta?.content ?? ''
        if (content) yield { content, done: false }
      }
    }
  }
}
```

- [ ] **Step 4: 实现 CodePlanClient**

结构与 ClaudeClient 一致，修改 provider 名、baseUrl 和 defaultModel。

```typescript
// src/main/llm/CodePlanClient.ts
import type { LLMRequest, LLMResponse, LLMStreamChunk, LLMClientConfig } from './types'
import { RotatingClient } from './RotatingClient'

export class CodePlanClient extends RotatingClient {
  readonly provider = 'codeplan'
  // ... 同 ClaudeClient 结构，仅 provider 不同
  // 阿里 Code Plan 同样兼容 OpenAI API 格式
}
```

- [ ] **Step 5: 实现 CostTracker（成本追踪）**

> **架构师 + 产品经理建议：** 记录每次 LLM 调用的 token 用量

```typescript
// src/main/llm/CostTracker.ts
import type { TokenUsage } from './types'
import { createChildLogger } from '../logger'

const log = createChildLogger('cost')

interface CostRecord {
  provider: string
  model: string
  usage: TokenUsage
  timestamp: number
}

export class CostTracker {
  private records: CostRecord[] = []
  private taskLogRepo: any  // 注入 taskLogRepo

  constructor(taskLogRepo?: any) {
    this.taskLogRepo = taskLogRepo
  }

  track(provider: string, model: string, usage: TokenUsage, taskLogId?: string): void {
    this.records.push({ provider, model, usage, timestamp: Date.now() })
    log.debug({ provider, model, ...usage }, 'Token usage tracked')

    // 持久化到 task_logs
    if (this.taskLogRepo && taskLogId) {
      this.taskLogRepo.updateTokenUsage(taskLogId, usage.promptTokens, usage.completionTokens, model)
    }
  }

  /** 获取今日总用量 */
  getTodaySummary(): { totalPromptTokens: number; totalCompletionTokens: number; byProvider: Record<string, TokenUsage> } {
    const today = new Date().setHours(0, 0, 0, 0)
    const todayRecords = this.records.filter(r => r.timestamp >= today)
    const byProvider: Record<string, TokenUsage> = {}
    let totalPrompt = 0, totalCompletion = 0

    for (const r of todayRecords) {
      totalPrompt += r.usage.promptTokens
      totalCompletion += r.usage.completionTokens
      if (!byProvider[r.provider]) byProvider[r.provider] = { promptTokens: 0, completionTokens: 0 }
      byProvider[r.provider].promptTokens += r.usage.promptTokens
      byProvider[r.provider].completionTokens += r.usage.completionTokens
    }

    return { totalPromptTokens: totalPrompt, totalCompletionTokens: totalCompletion, byProvider }
  }
}
```

- [ ] **Step 6: 实现 ClientFactory**

> **产品经理建议：** 路由/意图分类用便宜模型(CodePlan)，执行用强模型(Claude)

```typescript
// src/main/llm/ClientFactory.ts
import type { LLMClient, LLMClientConfig } from './types'
import { ClaudeClient } from './ClaudeClient'
import { CodePlanClient } from './CodePlanClient'

export function createLLMClient(config: LLMClientConfig): LLMClient {
  switch (config.provider) {
    case 'claude': return new ClaudeClient(config)
    case 'codeplan': return new CodePlanClient(config)
    default: throw new Error(`Unknown provider: ${config.provider}`)
  }
}

/**
 * 创建双客户端配置:
 * - routerClient: 便宜模型用于意图分类 / 任务拆分
 * - executorClient: 强模型用于实际执行
 */
export function createDualClients(configs: {
  router: LLMClientConfig
  executor: LLMClientConfig
}): { routerClient: LLMClient; executorClient: LLMClient } {
  return {
    routerClient: createLLMClient(configs.router),
    executorClient: createLLMClient(configs.executor)
  }
}
```

- [ ] **Step 7: 写测试（mock fetch）**

```typescript
// tests/unit/llm/claude-client.test.ts
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { ClaudeClient } from '../../../src/main/llm/ClaudeClient'

describe('ClaudeClient', () => {
  beforeEach(() => { vi.restoreAllMocks() })

  it('should send chat request and parse response', async () => {
    const mockResponse = {
      choices: [{ message: { content: 'Hello!' }, finish_reason: 'stop' }],
      model: 'claude-3',
      usage: { prompt_tokens: 10, completion_tokens: 5 }
    }
    vi.spyOn(globalThis, 'fetch').mockResolvedValue({
      ok: true, json: async () => mockResponse
    } as Response)

    const client = new ClaudeClient({
      provider: 'claude', apiKeys: ['key1'],
      baseUrl: 'http://gateway:8080', defaultModel: 'claude-3'
    })
    const res = await client.chat({ messages: [{ role: 'user', content: 'Hi' }] })
    expect(res.content).toBe('Hello!')
    expect(res.usage.promptTokens).toBe(10)
  })

  it('should retry on 429 and rotate keys', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch')
      .mockRejectedValueOnce(Object.assign(new Error('429'), { status: 429 }))
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          choices: [{ message: { content: 'OK' }, finish_reason: 'stop' }],
          model: 'claude-3', usage: { prompt_tokens: 5, completion_tokens: 3 }
        })
      } as Response)

    const client = new ClaudeClient({
      provider: 'claude', apiKeys: ['k1', 'k2'],
      baseUrl: 'http://gw:8080', defaultModel: 'claude-3',
      retryDelay: 10
    })
    const res = await client.chat({ messages: [{ role: 'user', content: 'Hi' }] })
    expect(res.content).toBe('OK')
    expect(fetchSpy).toHaveBeenCalledTimes(2)
  })

  it('should support abort signal', async () => {
    const controller = new AbortController()
    controller.abort()

    const client = new ClaudeClient({
      provider: 'claude', apiKeys: ['key1'],
      baseUrl: 'http://gateway:8080', defaultModel: 'claude-3'
    })

    await expect(
      client.chat({ messages: [{ role: 'user', content: 'Hi' }], abortSignal: controller.signal })
    ).rejects.toThrow()
  })
})
```

- [ ] **Step 8: 写 CostTracker 测试**

```typescript
// tests/unit/llm/cost-tracker.test.ts
import { describe, it, expect } from 'vitest'
import { CostTracker } from '../../../src/main/llm/CostTracker'

describe('CostTracker', () => {
  it('should track and summarize token usage', () => {
    const tracker = new CostTracker()
    tracker.track('claude', 'claude-3', { promptTokens: 100, completionTokens: 50 })
    tracker.track('codeplan', 'cp-v1', { promptTokens: 200, completionTokens: 80 })

    const summary = tracker.getTodaySummary()
    expect(summary.totalPromptTokens).toBe(300)
    expect(summary.totalCompletionTokens).toBe(130)
    expect(summary.byProvider.claude.promptTokens).toBe(100)
  })
})
```

- [ ] **Step 9: 运行测试**

```bash
npx vitest run tests/unit/llm/
```
Expected: ALL PASS

- [ ] **Step 10: Commit**

```bash
git add -A
git commit -m "feat: LLM client layer - claude + codeplan, rotating keys, stream fallback, cost tracking"
```
