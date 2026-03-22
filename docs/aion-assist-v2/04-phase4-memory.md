# Phase 4: 记忆系统

## Chunk 4: FTS5 全文检索 + LLM 总结

> **架构师建议整合：** FTS5 替代手动关键词匹配

---

### Task 4.1: 短期记忆 + 长期记忆 + 检索

**Files:**
- Create: `src/main/memory/types.ts`
- Create: `src/main/memory/ShortTermMemory.ts`
- Create: `src/main/memory/LongTermMemory.ts`
- Create: `src/main/memory/MemorySummarizer.ts`
- Create: `src/main/memory/MemoryRetriever.ts`
- Create: `src/main/memory/index.ts`
- Test: `tests/unit/memory/`

- [ ] **Step 1: 定义记忆类型**

```typescript
// src/main/memory/types.ts
export interface Memory {
  id: string
  userId: string
  category: 'summary' | 'preference' | 'knowledge' | 'experience'
  content: string
  keywords: string
  sourceConversationId?: string
  importance: number
  accessCount: number
  createdAt: string
  updatedAt: string
}

export interface MemorySearchResult {
  memory: Memory
  relevance: number  // FTS5 rank score
}
```

- [ ] **Step 2: 写 ShortTermMemory 测试**

```typescript
// tests/unit/memory/short-term.test.ts
import { describe, it, expect } from 'vitest'
import { ShortTermMemory } from '../../../src/main/memory/ShortTermMemory'

describe('ShortTermMemory', () => {
  it('should store and retrieve messages', () => {
    const stm = new ShortTermMemory(1000)
    stm.add({ role: 'user', content: 'hello' })
    stm.add({ role: 'assistant', content: 'hi there' })
    expect(stm.getMessages()).toHaveLength(2)
  })

  it('should trim old messages when exceeding token estimate', () => {
    const stm = new ShortTermMemory(50)  // very small window
    for (let i = 0; i < 20; i++) {
      stm.add({ role: 'user', content: `message ${i} with some extra content padding` })
    }
    // should have trimmed old messages
    expect(stm.getMessages().length).toBeLessThan(20)
    expect(stm.getMessages().length).toBeGreaterThan(1)
  })

  it('should clear all messages', () => {
    const stm = new ShortTermMemory()
    stm.add({ role: 'user', content: 'test' })
    stm.clear()
    expect(stm.getMessages()).toHaveLength(0)
  })
})
```

- [ ] **Step 3: 运行测试验证失败**

```bash
npx vitest run tests/unit/memory/short-term.test.ts
```
Expected: FAIL

- [ ] **Step 4: 实现 ShortTermMemory**

```typescript
// src/main/memory/ShortTermMemory.ts
import type { LLMMessage } from '../llm/types'

export class ShortTermMemory {
  private messages: LLMMessage[] = []
  private maxTokenEstimate: number

  constructor(maxTokens = 8000) {
    this.maxTokenEstimate = maxTokens
  }

  add(message: LLMMessage): void {
    this.messages.push(message)
    this.trim()
  }

  getMessages(): LLMMessage[] {
    return [...this.messages]
  }

  getRecentMessages(count: number): LLMMessage[] {
    return this.messages.slice(-count)
  }

  clear(): void {
    this.messages = []
  }

  private trim(): void {
    let totalChars = this.messages.reduce((sum, m) => sum + m.content.length, 0)
    while (totalChars > this.maxTokenEstimate * 2 && this.messages.length > 2) {
      const removed = this.messages.shift()!
      totalChars -= removed.content.length
    }
  }
}
```

- [ ] **Step 5: 运行测试验证通过**

```bash
npx vitest run tests/unit/memory/short-term.test.ts
```
Expected: PASS

- [ ] **Step 6: 实现 LongTermMemory（基于 FTS5）**

```typescript
// src/main/memory/LongTermMemory.ts
import type { Memory, MemorySearchResult } from './types'
import type { createMemoryRepo } from '../database/repositories/memoryRepo'
import { createChildLogger } from '../logger'

const log = createChildLogger('long-term-memory')

type MemoryRepo = ReturnType<typeof createMemoryRepo>

export class LongTermMemory {
  constructor(private repo: MemoryRepo) {}

  async store(data: {
    userId: string; category: string; content: string;
    keywords: string; importance: number; sourceConversationId?: string
  }): Promise<Memory> {
    const memory = this.repo.create({
      userId: data.userId,
      category: data.category,
      content: data.content,
      keywords: data.keywords,
      importance: data.importance,
      sourceConversationId: data.sourceConversationId
    })
    log.info({ userId: data.userId, category: data.category }, 'Memory stored')
    return memory
  }

  /**
   * FTS5 全文搜索（架构师建议替代手动关键词匹配）
   * 使用 SQLite FTS5 的 MATCH 语法 + rank 排序
   */
  async search(userId: string, query: string, limit = 5): Promise<MemorySearchResult[]> {
    // 将查询转换为 FTS5 友好格式
    const ftsQuery = this.buildFtsQuery(query)
    if (!ftsQuery) {
      // 空查询 fallback: 按 importance 返回最近记忆
      return this.repo.getByUserId(userId)
        .slice(0, limit)
        .map(m => ({ memory: m, relevance: m.importance / 10 }))
    }

    try {
      const results = this.repo.search(userId, ftsQuery, limit)
      return results.map((m, i) => ({
        memory: m,
        relevance: 1 - (i * 0.1)  // 简单的位置权重
      }))
    } catch (err) {
      log.warn({ err, query: ftsQuery }, 'FTS5 search failed, falling back to basic search')
      // FTS5 查询语法错误时 fallback
      return this.repo.getByUserId(userId)
        .slice(0, limit)
        .map(m => ({ memory: m, relevance: m.importance / 10 }))
    }
  }

  /**
   * 将自然语言查询转换为 FTS5 查询
   * "React server components" → "React OR server OR components"
   */
  private buildFtsQuery(text: string): string {
    const words = text
      .replace(/[，。！？、；：""''（）\[\]{}]/g, ' ')
      .split(/\s+/)
      .filter(w => w.length > 1)
    if (words.length === 0) return ''
    return words.join(' OR ')
  }
}
```

- [ ] **Step 7: 实现 MemorySummarizer（LLM 驱动）**

```typescript
// src/main/memory/MemorySummarizer.ts
import type { LLMClient } from '../llm/types'
import { createChildLogger } from '../logger'

const log = createChildLogger('memory-summarizer')

const SUMMARIZE_PROMPT = `请对以下 Agent 任务结果生成结构化记忆条目。

输出 JSON:
{
  "category": "summary|preference|knowledge|experience",
  "content": "简洁的记忆内容(50字以内)",
  "keywords": "逗号分隔关键词",
  "importance": 1-10
}

规则:
- category 根据内容类型选择
- content 必须简洁，只保留关键信息
- keywords 用于全文检索，包含核心术语
- importance 根据对用户未来的价值评分`

export class MemorySummarizer {
  constructor(private llmClient: LLMClient) {}

  async summarizeTaskResult(agentOutput: string, taskDescription: string): Promise<{
    category: string; content: string; keywords: string; importance: number
  }> {
    try {
      const response = await this.llmClient.chat({
        messages: [
          { role: 'system', content: SUMMARIZE_PROMPT },
          { role: 'user', content: `任务: ${taskDescription}\n结果: ${agentOutput.slice(0, 500)}` }
        ],
        temperature: 0.3,
        maxTokens: 256
      })

      const match = response.content.match(/\{[\s\S]*\}/)
      if (match) {
        const parsed = JSON.parse(match[0])
        return {
          category: parsed.category ?? 'summary',
          content: parsed.content ?? agentOutput.slice(0, 200),
          keywords: parsed.keywords ?? '',
          importance: Math.min(10, Math.max(1, parsed.importance ?? 5))
        }
      }
    } catch (err) {
      log.warn({ err }, 'Memory summarization failed')
    }

    return {
      category: 'summary',
      content: agentOutput.slice(0, 200),
      keywords: '',
      importance: 5
    }
  }

  async compressMemories(memories: string[]): Promise<string> {
    const response = await this.llmClient.chat({
      messages: [
        { role: 'system', content: '请将以下多条记忆合并压缩为一条精炼的记忆，保留关键信息:' },
        { role: 'user', content: memories.join('\n---\n') }
      ],
      temperature: 0.3
    })
    return response.content
  }
}
```

- [ ] **Step 8: 实现 MemoryRetriever（统一检索入口）**

```typescript
// src/main/memory/MemoryRetriever.ts
import type { LongTermMemory } from './LongTermMemory'
import type { ShortTermMemory } from './ShortTermMemory'

export class MemoryRetriever {
  constructor(
    private shortTerm: ShortTermMemory,
    private longTerm: LongTermMemory
  ) {}

  async getRelevantContext(userId: string, query: string): Promise<string[]> {
    // 1. 短期记忆: 最近对话
    const recentMessages = this.shortTerm.getRecentMessages(5)
      .map(m => `[${m.role}] ${m.content}`)

    // 2. 长期记忆: FTS5 全文检索
    const longTermResults = await this.longTerm.search(userId, query, 3)
    const longTermContext = longTermResults.map(r =>
      `[记忆-${r.memory.category}] ${r.memory.content}`
    )

    return [...longTermContext, ...recentMessages]
  }
}
```

- [ ] **Step 9: 写 LongTermMemory + MemoryRetriever 集成测试**

```typescript
// tests/unit/memory/long-term.test.ts
import { describe, it, expect, beforeEach } from 'vitest'
import { createDatabase } from '../../../src/main/database/connection'
import { runMigrations } from '../../../src/main/database/migrations'
import { createUserRepo } from '../../../src/main/database/repositories/userRepo'
import { createMemoryRepo } from '../../../src/main/database/repositories/memoryRepo'
import { LongTermMemory } from '../../../src/main/memory/LongTermMemory'

describe('LongTermMemory with FTS5', () => {
  let ltm: LongTermMemory
  let userId: string

  beforeEach(() => {
    const db = createDatabase(':memory:')
    runMigrations(db)
    const userRepo = createUserRepo(db)
    const user = userRepo.create('Alice', 'tok-1')
    userId = user.id
    ltm = new LongTermMemory(createMemoryRepo(db))
  })

  it('should store and search memories via FTS5', async () => {
    await ltm.store({
      userId, category: 'knowledge',
      content: 'React 19 支持 Server Components 和 Suspense',
      keywords: 'React,Server Components,Suspense',
      importance: 8
    })
    await ltm.store({
      userId, category: 'experience',
      content: 'Python pytest 配合 fixture 做单元测试效果最好',
      keywords: 'Python,pytest,fixture,单元测试',
      importance: 7
    })

    const results = await ltm.search(userId, 'React Server')
    expect(results.length).toBeGreaterThan(0)
    expect(results[0].memory.content).toContain('React')
  })

  it('should fallback gracefully on empty query', async () => {
    await ltm.store({
      userId, category: 'summary', content: 'test memory',
      keywords: 'test', importance: 5
    })
    const results = await ltm.search(userId, '')
    expect(results.length).toBeGreaterThan(0)
  })
})
```

- [ ] **Step 10: 运行全部记忆测试**

```bash
npx vitest run tests/unit/memory/
```
Expected: ALL PASS

- [ ] **Step 11: Commit**

```bash
git add -A
git commit -m "feat: memory system - FTS5 full-text search, short/long term, summarizer, retriever"
```
