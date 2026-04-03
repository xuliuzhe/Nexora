# Nexora v2 实施计划

> **For agentic workers:** REQUIRED: Use superpowers:subagent-driven-development (if subagents available) or superpowers:executing-plans to implement this plan. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 构建一个个人 AI 工作站 Web 服务，支持通过 Web Chat 和飞书对话驱动 AI Agent，具备工作流沉淀和三层记忆系统。

**Architecture:** Bun monorepo（server + web + shared），Hono Web Server + React SPA，参考 CCB 的 QueryEngine/Tool 模式实现自由任务执行引擎，加上 Nexora 独创的工作流引擎和能力沉淀机制。

**Tech Stack:** Bun, Hono, React 19, Vite, Arco Design, Zod, lark-cli

**Spec:** `docs/superpowers/specs/2026-04-03-nexora-v2-design.md`

---

## Chunk 1: 项目脚手架 + 共享类型 + 文件存储层

建立 monorepo 骨架，定义核心类型，实现文件持久化层（JSONL 读写 + 文件锁），确保 `bun run dev` 能启动空服务。

### Task 1: 初始化 Bun Monorepo

**Files:**
- Create: `packages/server/package.json`
- Create: `packages/server/tsconfig.json`
- Create: `packages/server/src/index.ts`
- Create: `packages/web/package.json`
- Create: `packages/web/tsconfig.json`
- Create: `packages/web/index.html`
- Create: `packages/web/src/main.tsx`
- Create: `packages/web/vite.config.ts`
- Create: `packages/shared/package.json`
- Create: `packages/shared/tsconfig.json`
- Create: `packages/shared/src/index.ts`
- Create: `biome.json`
- Create: `.githooks/pre-commit`
- Modify: `package.json` (root)
- Modify: `.gitignore`

- [ ] **Step 1: 清理旧代码目录结构**

当前仓库有旧的 Nexora v1 代码（`src/`）和 CCB 源码（`claude-code-main/`）。为避免冲突，旧代码保持不动，v2 代码全部在 `packages/` 下新建。

更新根目录 `package.json`：

```json
{
  "name": "nexora",
  "private": true,
  "workspaces": ["packages/*"],
  "scripts": {
    "dev": "bun run --filter server dev",
    "dev:web": "bun run --filter web dev",
    "build": "bun run --filter '*' build",
    "test": "bun run --filter '*' test",
    "typecheck": "bun run --filter '*' typecheck",
    "lint": "biome check .",
    "lint:fix": "biome check --write .",
    "format": "biome format --write .",
    "check": "bun run lint && bun run typecheck && bun run test"
  },
  "devDependencies": {
    "@biomejs/biome": "^1.9"
  }
}
```

更新 `.gitignore`（追加 v2 相关条目）：

```
# v2
packages/*/dist/
data/conversations/
data/traces/
data/cost/
.nexora/settings.json
*.lock.lock
```

- [ ] **Step 1.5: 配置 Biome + Git hooks**

`biome.json`:

```json
{
  "$schema": "https://biomejs.dev/schemas/1.9.0/schema.json",
  "organizeImports": { "enabled": true },
  "formatter": {
    "enabled": true,
    "indentStyle": "space",
    "indentWidth": 2,
    "lineWidth": 100
  },
  "linter": {
    "enabled": true,
    "rules": {
      "recommended": true,
      "suspicious": {
        "noExplicitAny": "warn"
      },
      "complexity": {
        "noForEach": "off",
        "noExcessiveCognitiveComplexity": {
          "level": "warn",
          "options": { "maxAllowedComplexity": 15 }
        }
      }
    }
  },
  "files": {
    "ignore": [
      "node_modules",
      "dist",
      "claude-code-main",
      "src",
      "data"
    ]
  }
}
```

`.githooks/pre-commit`:

```bash
#!/bin/bash
echo "Running pre-commit checks..."

# Format + Lint
bun run lint || { echo "Lint failed"; exit 1; }

# Type check
bun run typecheck || { echo "Type check failed"; exit 1; }

echo "Pre-commit checks passed"
```

激活 Git hooks：

```bash
git config core.hooksPath .githooks
chmod +x .githooks/pre-commit
```

- [ ] **Step 2: 创建 shared 包**

`packages/shared/package.json`:

```json
{
  "name": "@nexora/shared",
  "version": "0.1.0",
  "private": true,
  "type": "module",
  "main": "src/index.ts",
  "types": "src/index.ts",
  "dependencies": {
    "zod": "^3.24"
  }
}
```

`packages/shared/tsconfig.json`:

```json
{
  "compilerOptions": {
    "target": "ESNext",
    "module": "ESNext",
    "moduleResolution": "bundler",
    "strict": true,
    "esModuleInterop": true,
    "skipLibCheck": true,
    "declaration": true,
    "outDir": "dist",
    "rootDir": "src"
  },
  "include": ["src"]
}
```

`packages/shared/src/index.ts`:

```typescript
export * from './types.js'
export * from './schemas.js'
```

- [ ] **Step 3: 创建 server 包**

`packages/server/package.json`:

```json
{
  "name": "@nexora/server",
  "version": "0.1.0",
  "private": true,
  "type": "module",
  "scripts": {
    "dev": "bun run --watch src/index.ts",
    "build": "bun build src/index.ts --outdir dist --target bun",
    "test": "bun test",
    "typecheck": "tsc --noEmit"
  },
  "dependencies": {
    "@nexora/shared": "workspace:*",
    "hono": "^4.7",
    "zod": "^3.24",
    "@anthropic-ai/sdk": "^0.80",
    "yaml": "^2.8"
  },
  "devDependencies": {
    "@types/bun": "latest",
    "typescript": "^5.9"
  }
}
```

`packages/server/src/index.ts`:

```typescript
import { Hono } from 'hono'
import { cors } from 'hono/cors'

const app = new Hono()

app.use('*', cors())

app.get('/health', (c) => c.json({ status: 'ok', version: '0.1.0' }))

const port = Number(process.env.PORT ?? 3000)
console.log(`Nexora server starting on port ${port}`)

export default {
  port,
  fetch: app.fetch,
}
```

- [ ] **Step 4: 创建 web 包**

`packages/web/package.json`:

```json
{
  "name": "@nexora/web",
  "version": "0.1.0",
  "private": true,
  "type": "module",
  "scripts": {
    "dev": "vite",
    "build": "vite build",
    "typecheck": "tsc --noEmit"
  },
  "dependencies": {
    "@arco-design/web-react": "^2.66",
    "react": "^19.0",
    "react-dom": "^19.0",
    "react-router": "^7.0"
  },
  "devDependencies": {
    "@types/react": "^19.0",
    "@types/react-dom": "^19.0",
    "@vitejs/plugin-react": "^4.0",
    "typescript": "^5.9",
    "vite": "^6.0"
  }
}
```

`packages/web/vite.config.ts`:

```typescript
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    proxy: {
      '/api': 'http://localhost:3000',
      '/ws': { target: 'ws://localhost:3000', ws: true },
    },
  },
})
```

`packages/web/index.html`:

```html
<!DOCTYPE html>
<html lang="zh-CN">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Nexora</title>
</head>
<body>
  <div id="root"></div>
  <script type="module" src="/src/main.tsx"></script>
</body>
</html>
```

`packages/web/src/main.tsx`:

```tsx
import React from 'react'
import { createRoot } from 'react-dom/client'

function App() {
  return <div style={{ padding: 20 }}>Nexora v2</div>
}

createRoot(document.getElementById('root')!).render(<App />)
```

`packages/web/tsconfig.json`:

```json
{
  "compilerOptions": {
    "target": "ESNext",
    "module": "ESNext",
    "moduleResolution": "bundler",
    "strict": true,
    "jsx": "react-jsx",
    "esModuleInterop": true,
    "skipLibCheck": true,
    "lib": ["ESNext", "DOM", "DOM.Iterable"]
  },
  "include": ["src"]
}
```

- [ ] **Step 5: 安装依赖并验证启动**

```bash
bun install
```

验证 server:

```bash
bun run dev
# 访问 http://localhost:3000/health → {"status":"ok","version":"0.1.0"}
```

验证 web (另一个终端):

```bash
bun run dev:web
# 访问 http://localhost:5173 → 显示 "Nexora v2"
```

- [ ] **Step 6: Commit**

```bash
git add packages/ package.json
git commit -m "feat: initialize Bun monorepo with server, web, shared packages"
```

---

### Task 2: 定义共享类型和 Schema

**Files:**
- Create: `packages/shared/src/types.ts`
- Create: `packages/shared/src/schemas.ts`
- Test: `packages/shared/src/schemas.test.ts`

- [ ] **Step 1: 写类型测试**

`packages/shared/src/schemas.test.ts`:

```typescript
import { describe, it, expect } from 'bun:test'
import { MessageSchema, AgentConfigSchema, WorkflowDefSchema, MemorySchema } from './schemas.js'

describe('MessageSchema', () => {
  it('validates a user message', () => {
    const msg = { role: 'user', content: 'hello' }
    expect(MessageSchema.parse(msg)).toEqual(msg)
  })

  it('validates a tool message', () => {
    const msg = { role: 'tool', content: 'result', toolCallId: 'call_123' }
    expect(MessageSchema.parse(msg)).toEqual(msg)
  })

  it('rejects invalid role', () => {
    expect(() => MessageSchema.parse({ role: 'invalid', content: '' })).toThrow()
  })
})

describe('AgentConfigSchema', () => {
  it('validates a minimal agent config', () => {
    const config = {
      name: 'router',
      description: 'Routes messages',
      model: 'cheap',
      tools: ['AgentTool'],
      memoryScope: 'global',
    }
    expect(AgentConfigSchema.parse(config).name).toBe('router')
  })
})

describe('WorkflowDefSchema', () => {
  it('validates a workflow definition', () => {
    const wf = {
      id: 'deploy',
      name: 'Deploy',
      project: 'nexora',
      triggers: ['deploy*'],
      steps: [{ name: 'check', type: 'script', script: 'check.sh' }],
    }
    expect(WorkflowDefSchema.parse(wf).steps).toHaveLength(1)
  })
})

describe('MemorySchema', () => {
  it('validates a memory entry', () => {
    const mem = {
      scope: 'project',
      scopeId: 'nexora',
      category: 'knowledge',
      content: 'Uses Hono framework',
    }
    expect(MemorySchema.parse(mem).scope).toBe('project')
  })
})
```

- [ ] **Step 2: 运行测试确认失败**

```bash
cd packages/shared && bun test
```

Expected: FAIL — modules not found.

- [ ] **Step 3: 实现共享类型**

`packages/shared/src/types.ts`:

```typescript
export type MessageRole = 'user' | 'assistant' | 'system' | 'tool'

export interface Message {
  role: MessageRole
  content: string
  toolCallId?: string
}

export interface ToolCall {
  id: string
  name: string
  input: Record<string, unknown>
}

export interface ToolResult {
  success: boolean
  output: string
  error?: string
}

export interface LLMResponse {
  content: string
  toolCalls?: ToolCall[]
  usage: { inputTokens: number; outputTokens: number }
  model: string
  finishReason: string
}

export type MemoryScope = 'global' | 'project' | 'workflow' | 'agent'
export type MemoryCategory = 'preference' | 'knowledge' | 'experience'

export type ModelTier = 'cheap' | 'expensive'
export type AgentMemoryScope = 'global' | 'project' | 'own'

export type WorkflowStepType = 'script' | 'tool' | 'command' | 'llm_decision'
export type WorkflowStepStatus = 'pending' | 'running' | 'success' | 'failed' | 'skipped'
export type WorkflowRunStatus = 'pending' | 'running' | 'success' | 'failed' | 'cancelled'

export interface WSMessage {
  type: 'llm_chunk' | 'tool_start' | 'tool_progress' | 'tool_result'
    | 'agent_event' | 'workflow_step' | 'done' | 'error'
  taskId: string
  timestamp: number
  data: unknown
}
```

- [ ] **Step 4: 实现 Zod Schema**

`packages/shared/src/schemas.ts`:

```typescript
import { z } from 'zod'

export const MessageSchema = z.object({
  role: z.enum(['user', 'assistant', 'system', 'tool']),
  content: z.string(),
  toolCallId: z.string().optional(),
})

export const ToolCallSchema = z.object({
  id: z.string(),
  name: z.string(),
  input: z.record(z.unknown()),
})

export const AgentConfigSchema = z.object({
  name: z.string(),
  description: z.string(),
  model: z.enum(['cheap', 'expensive']).default('cheap'),
  autoUpgrade: z.boolean().default(false),
  tools: z.array(z.string()).default([]),
  memoryScope: z.enum(['global', 'project', 'own']).default('global'),
  systemPrompt: z.string().optional(),
  maxToolRounds: z.number().default(20),
  maxDepth: z.number().default(5),
})

export const WorkflowStepSchema = z.object({
  name: z.string(),
  type: z.enum(['script', 'tool', 'command', 'llm_decision']).default('script'),
  script: z.string().optional(),
  tool: z.string().optional(),
  command: z.string().optional(),
  args: z.record(z.unknown()).optional(),
  expect: z.union([z.string(), z.record(z.unknown())]).optional(),
  concurrent: z.boolean().default(false),
  timeout: z.string().optional(),
})

export const WorkflowDefSchema = z.object({
  id: z.string(),
  name: z.string(),
  project: z.string().optional(),
  triggers: z.array(z.string()).default([]),
  steps: z.array(WorkflowStepSchema),
  onStepError: z.string().default('escalate_to_llm'),
  onComplete: z.string().default('notify_user'),
})

export const MemorySchema = z.object({
  scope: z.enum(['global', 'project', 'workflow', 'agent']),
  scopeId: z.string().optional(),
  category: z.enum(['preference', 'knowledge', 'experience']),
  content: z.string(),
})

export type AgentConfig = z.infer<typeof AgentConfigSchema>
export type WorkflowDef = z.infer<typeof WorkflowDefSchema>
export type WorkflowStep = z.infer<typeof WorkflowStepSchema>
export type Memory = z.infer<typeof MemorySchema>
```

- [ ] **Step 5: 运行测试确认通过**

```bash
cd packages/shared && bun test
```

Expected: ALL PASS.

- [ ] **Step 6: Commit**

```bash
git add packages/shared/
git commit -m "feat: add shared types and Zod schemas for messages, agents, workflows, memory"
```

---

### Task 3: 文件存储层（JSONL + 文件锁）

参考 Claude Code 的 sessionStorage 模式，实现 JSONL 追加写入和对话存储。

**Files:**
- Create: `packages/server/src/storage/jsonl.ts`
- Create: `packages/server/src/storage/lock.ts`
- Create: `packages/server/src/storage/conversation.ts`
- Create: `packages/server/src/storage/paths.ts`
- Test: `packages/server/src/storage/jsonl.test.ts`
- Test: `packages/server/src/storage/conversation.test.ts`

- [ ] **Step 1: 写 JSONL 读写测试**

`packages/server/src/storage/jsonl.test.ts`:

```typescript
import { describe, it, expect, beforeEach, afterEach } from 'bun:test'
import { appendJsonl, readJsonl, readJsonlStream } from './jsonl.js'
import { mkdtemp, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'

let tempDir: string

beforeEach(async () => {
  tempDir = await mkdtemp(join(tmpdir(), 'nexora-test-'))
})

afterEach(async () => {
  await rm(tempDir, { recursive: true })
})

describe('appendJsonl', () => {
  it('appends a single object', async () => {
    const file = join(tempDir, 'test.jsonl')
    await appendJsonl(file, { msg: 'hello' })
    const lines = await readJsonl(file)
    expect(lines).toHaveLength(1)
    expect(lines[0].msg).toBe('hello')
  })

  it('appends multiple objects', async () => {
    const file = join(tempDir, 'test.jsonl')
    await appendJsonl(file, { id: 1 })
    await appendJsonl(file, { id: 2 })
    await appendJsonl(file, { id: 3 })
    const lines = await readJsonl(file)
    expect(lines).toHaveLength(3)
    expect(lines[2].id).toBe(3)
  })

  it('creates file if not exists', async () => {
    const file = join(tempDir, 'sub/dir/test.jsonl')
    await appendJsonl(file, { ok: true })
    const lines = await readJsonl(file)
    expect(lines).toHaveLength(1)
  })
})

describe('readJsonl', () => {
  it('returns empty array for missing file', async () => {
    const lines = await readJsonl(join(tempDir, 'nope.jsonl'))
    expect(lines).toEqual([])
  })
})
```

- [ ] **Step 2: 运行测试确认失败**

```bash
cd packages/server && bun test src/storage/jsonl.test.ts
```

Expected: FAIL — modules not found.

- [ ] **Step 3: 实现 paths.ts（数据目录解析）**

`packages/server/src/storage/paths.ts`:

```typescript
import { join } from 'node:path'

const DATA_DIR = process.env.NEXORA_DATA_DIR ?? './data'

export function getDataDir() { return DATA_DIR }
export function getConversationsDir() { return join(DATA_DIR, 'conversations') }
export function getMemoryDir() { return join(DATA_DIR, 'memory') }
export function getTracesDir() { return join(DATA_DIR, 'traces') }
export function getCostDir() { return join(DATA_DIR, 'cost') }
export function getProposalsDir() { return join(DATA_DIR, 'proposals') }
```

- [ ] **Step 4: 实现 lock.ts（文件锁）**

`packages/server/src/storage/lock.ts`:

```typescript
import { existsSync } from 'node:fs'
import { writeFile, unlink, mkdir } from 'node:fs/promises'
import { dirname, join } from 'node:path'

const STALE_MS = 10_000
const RETRY_COUNT = 3
const RETRY_DELAY_MS = 50

export async function withFileLock<T>(filePath: string, fn: () => Promise<T>): Promise<T> {
  const lockPath = filePath + '.lock'
  await mkdir(dirname(lockPath), { recursive: true })

  for (let attempt = 0; attempt < RETRY_COUNT; attempt++) {
    // Check for stale lock
    if (existsSync(lockPath)) {
      const stat = Bun.file(lockPath)
      const mtime = (await stat.exists()) ? new Date(stat.lastModified).getTime() : 0
      if (Date.now() - mtime > STALE_MS) {
        await unlink(lockPath).catch(() => {})
      } else {
        await Bun.sleep(RETRY_DELAY_MS * (attempt + 1))
        continue
      }
    }

    try {
      await writeFile(lockPath, String(process.pid), { flag: 'wx' })
      try {
        return await fn()
      } finally {
        await unlink(lockPath).catch(() => {})
      }
    } catch (err: any) {
      if (err.code === 'EEXIST') {
        await Bun.sleep(RETRY_DELAY_MS * (attempt + 1))
        continue
      }
      throw err
    }
  }

  throw new Error(`Failed to acquire lock on ${filePath} after ${RETRY_COUNT} attempts`)
}
```

- [ ] **Step 5: 实现 jsonl.ts（JSONL 读写）**

`packages/server/src/storage/jsonl.ts`:

```typescript
import { appendFile, readFile, mkdir } from 'node:fs/promises'
import { dirname } from 'node:path'
import { withFileLock } from './lock.js'

export async function appendJsonl(filePath: string, data: Record<string, unknown>): Promise<void> {
  await mkdir(dirname(filePath), { recursive: true })
  const line = JSON.stringify(data) + '\n'
  await withFileLock(filePath, () => appendFile(filePath, line, 'utf-8'))
}

export async function readJsonl<T = Record<string, unknown>>(filePath: string): Promise<T[]> {
  try {
    const content = await readFile(filePath, 'utf-8')
    return content
      .split('\n')
      .filter((line) => line.trim())
      .map((line) => JSON.parse(line) as T)
  } catch (err: any) {
    if (err.code === 'ENOENT') return []
    throw err
  }
}

export async function readJsonlHead<T = Record<string, unknown>>(filePath: string): Promise<T | null> {
  try {
    const content = await readFile(filePath, 'utf-8')
    const firstLine = content.split('\n')[0]?.trim()
    return firstLine ? (JSON.parse(firstLine) as T) : null
  } catch {
    return null
  }
}
```

- [ ] **Step 6: 运行 JSONL 测试确认通过**

```bash
cd packages/server && bun test src/storage/jsonl.test.ts
```

Expected: ALL PASS.

- [ ] **Step 7: 写对话存储测试**

`packages/server/src/storage/conversation.test.ts`:

```typescript
import { describe, it, expect, beforeEach, afterEach } from 'bun:test'
import { ConversationStore } from './conversation.js'
import { mkdtemp, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'

let tempDir: string
let store: ConversationStore

beforeEach(async () => {
  tempDir = await mkdtemp(join(tmpdir(), 'nexora-conv-'))
  store = new ConversationStore(tempDir)
})

afterEach(async () => {
  await rm(tempDir, { recursive: true })
})

describe('ConversationStore', () => {
  it('creates a conversation and lists it', async () => {
    const conv = await store.create('Test Chat')
    const list = await store.list()
    expect(list).toHaveLength(1)
    expect(list[0].title).toBe('Test Chat')
    expect(list[0].id).toBe(conv.id)
  })

  it('appends and reads messages', async () => {
    const conv = await store.create('Chat')
    await store.appendMessage(conv.id, { role: 'user', content: 'hello' })
    await store.appendMessage(conv.id, { role: 'assistant', content: 'hi there' })

    const messages = await store.getMessages(conv.id)
    expect(messages).toHaveLength(2)
    expect(messages[0].role).toBe('user')
    expect(messages[1].content).toBe('hi there')
  })

  it('returns empty messages for new conversation', async () => {
    const conv = await store.create('Empty')
    const messages = await store.getMessages(conv.id)
    expect(messages).toEqual([])
  })
})
```

- [ ] **Step 8: 实现 ConversationStore**

`packages/server/src/storage/conversation.ts`:

```typescript
import { readdir } from 'node:fs/promises'
import { join } from 'node:path'
import { appendJsonl, readJsonl, readJsonlHead } from './jsonl.js'

interface ConversationMeta {
  _meta: true
  id: string
  title: string
  channel: string
  project?: string
  createdAt: string
}

interface StoredMessage {
  role: string
  content: string
  toolCallId?: string
  toolCalls?: Array<{ id: string; name: string; input: Record<string, unknown> }>
  timestamp: string
}

export class ConversationStore {
  constructor(private dir: string) {}

  async create(title?: string, project?: string, channel = 'web') {
    const id = crypto.randomUUID()
    const meta: ConversationMeta = {
      _meta: true,
      id,
      title: title ?? 'New Chat',
      channel,
      project,
      createdAt: new Date().toISOString(),
    }
    const filePath = join(this.dir, `${id}.jsonl`)
    await appendJsonl(filePath, meta as any)
    return meta
  }

  async list(): Promise<ConversationMeta[]> {
    let files: string[]
    try {
      files = (await readdir(this.dir)).filter((f) => f.endsWith('.jsonl'))
    } catch {
      return []
    }

    const metas: ConversationMeta[] = []
    for (const file of files) {
      const head = await readJsonlHead<ConversationMeta>(join(this.dir, file))
      if (head?._meta) metas.push(head)
    }

    return metas.sort((a, b) =>
      new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    )
  }

  async appendMessage(conversationId: string, msg: Omit<StoredMessage, 'timestamp'>) {
    const filePath = join(this.dir, `${conversationId}.jsonl`)
    const stored: StoredMessage = { ...msg, timestamp: new Date().toISOString() }
    await appendJsonl(filePath, stored as any)
    return stored
  }

  async getMessages(conversationId: string): Promise<StoredMessage[]> {
    const filePath = join(this.dir, `${conversationId}.jsonl`)
    const lines = await readJsonl<any>(filePath)
    // Filter out _meta line
    return lines.filter((l) => !l._meta)
  }
}
```

- [ ] **Step 9: 运行对话存储测试确认通过**

```bash
cd packages/server && bun test src/storage/conversation.test.ts
```

Expected: ALL PASS.

- [ ] **Step 10: Commit**

```bash
git add packages/server/src/storage/
git commit -m "feat: add file-based storage layer (JSONL, file lock, conversation store)"
```

---

## Chunk 2: 工具系统 + LLM API 层

实现 Tool 接口、内置工具（BashTool）、LLM API 调用层。完成后可以通过代码直接调用 LLM 并执行工具。

### Task 4: Tool 接口定义

**Files:**
- Create: `packages/server/src/engine/tools/types.ts`
- Create: `packages/server/src/engine/tools/buildTool.ts`
- Test: `packages/server/src/engine/tools/buildTool.test.ts`

- [ ] **Step 1: 写 buildTool 测试**

`packages/server/src/engine/tools/buildTool.test.ts`:

```typescript
import { describe, it, expect } from 'bun:test'
import { z } from 'zod'
import { buildTool } from './buildTool.js'

describe('buildTool', () => {
  it('creates a tool with defaults', () => {
    const tool = buildTool({
      name: 'test-tool',
      description: 'A test tool',
      inputSchema: z.object({ message: z.string() }),
      call: async ({ message }) => ({ success: true, output: message }),
    })

    expect(tool.name).toBe('test-tool')
    expect(tool.isConcurrencySafe).toBe(false)
    expect(tool.isReadOnly).toBe(false)
  })

  it('executes tool call', async () => {
    const tool = buildTool({
      name: 'echo',
      description: 'Echoes input',
      inputSchema: z.object({ text: z.string() }),
      call: async ({ text }) => ({ success: true, output: `Echo: ${text}` }),
    })

    const result = await tool.call({ text: 'hello' })
    expect(result.output).toBe('Echo: hello')
  })

  it('respects concurrency safe flag', () => {
    const tool = buildTool({
      name: 'reader',
      description: 'Reads stuff',
      inputSchema: z.object({}),
      isConcurrencySafe: true,
      isReadOnly: true,
      call: async () => ({ success: true, output: 'ok' }),
    })

    expect(tool.isConcurrencySafe).toBe(true)
    expect(tool.isReadOnly).toBe(true)
  })
})
```

- [ ] **Step 2: 运行测试确认失败**

```bash
cd packages/server && bun test src/engine/tools/buildTool.test.ts
```

- [ ] **Step 3: 实现 Tool 类型和 buildTool**

`packages/server/src/engine/tools/types.ts`:

```typescript
import type { z } from 'zod'

export interface ToolResult {
  success: boolean
  output: string
  error?: string
}

export interface ToolDef<TInput = any> {
  name: string
  description: string
  inputSchema: z.ZodType<TInput>
  call: (input: TInput) => Promise<ToolResult>
  isConcurrencySafe?: boolean
  isReadOnly?: boolean
  dangerLevel?: 'safe' | 'normal' | 'dangerous'
}

export interface Tool<TInput = any> extends Required<Pick<ToolDef<TInput>,
  'name' | 'description' | 'inputSchema' | 'call' | 'isConcurrencySafe' | 'isReadOnly' | 'dangerLevel'
>> {
  toJSON(): { name: string; description: string; input_schema: Record<string, unknown> }
}
```

`packages/server/src/engine/tools/buildTool.ts`:

```typescript
import { zodToJsonSchema } from 'zod-to-json-schema'
import type { ToolDef, Tool } from './types.js'

const DEFAULTS = {
  isConcurrencySafe: false,
  isReadOnly: false,
  dangerLevel: 'normal' as const,
}

export function buildTool<TInput>(def: ToolDef<TInput>): Tool<TInput> {
  return {
    ...DEFAULTS,
    ...def,
    toJSON() {
      return {
        name: def.name,
        description: def.description,
        input_schema: zodToJsonSchema(def.inputSchema, { target: 'openAi' }),
      }
    },
  }
}
```

- [ ] **Step 4: 安装 zod-to-json-schema 依赖**

```bash
cd packages/server && bun add zod-to-json-schema
```

- [ ] **Step 5: 运行测试确认通过**

```bash
cd packages/server && bun test src/engine/tools/buildTool.test.ts
```

Expected: ALL PASS.

- [ ] **Step 6: Commit**

```bash
git add packages/server/src/engine/tools/
git commit -m "feat: add Tool interface and buildTool factory"
```

---

### Task 5: BashTool 实现

**Files:**
- Create: `packages/server/src/engine/tools/bash/bashTool.ts`
- Test: `packages/server/src/engine/tools/bash/bashTool.test.ts`

- [ ] **Step 1: 写 BashTool 测试**

`packages/server/src/engine/tools/bash/bashTool.test.ts`:

```typescript
import { describe, it, expect } from 'bun:test'
import { bashTool } from './bashTool.js'

describe('BashTool', () => {
  it('executes a simple command', async () => {
    const result = await bashTool.call({ command: 'echo hello' })
    expect(result.success).toBe(true)
    expect(result.output.trim()).toBe('hello')
  })

  it('handles command failure', async () => {
    const result = await bashTool.call({ command: 'exit 1' })
    expect(result.success).toBe(false)
  })

  it('respects timeout', async () => {
    const result = await bashTool.call({ command: 'sleep 10', timeout: 1000 })
    expect(result.success).toBe(false)
    expect(result.error).toContain('timeout')
  })

  it('captures stderr', async () => {
    const result = await bashTool.call({ command: 'echo error >&2 && exit 1' })
    expect(result.success).toBe(false)
    expect(result.output).toContain('error')
  })

  it('has correct metadata', () => {
    expect(bashTool.name).toBe('BashTool')
    expect(bashTool.isConcurrencySafe).toBe(false)
    expect(bashTool.dangerLevel).toBe('dangerous')
  })
})
```

- [ ] **Step 2: 运行测试确认失败**

```bash
cd packages/server && bun test src/engine/tools/bash/bashTool.test.ts
```

- [ ] **Step 3: 实现 BashTool**

`packages/server/src/engine/tools/bash/bashTool.ts`:

```typescript
import { z } from 'zod'
import { buildTool } from '../buildTool.js'

const inputSchema = z.object({
  command: z.string().describe('The shell command to execute'),
  timeout: z.number().optional().default(120_000).describe('Timeout in milliseconds'),
  cwd: z.string().optional().describe('Working directory'),
})

export const bashTool = buildTool({
  name: 'BashTool',
  description: 'Execute a shell command and return its output',
  inputSchema,
  isConcurrencySafe: false,
  dangerLevel: 'dangerous',
  async call({ command, timeout, cwd }) {
    try {
      const proc = Bun.spawn(['bash', '-c', command], {
        cwd: cwd ?? process.cwd(),
        stdout: 'pipe',
        stderr: 'pipe',
      })

      const timeoutId = setTimeout(() => proc.kill(), timeout)

      const [stdout, stderr] = await Promise.all([
        new Response(proc.stdout).text(),
        new Response(proc.stderr).text(),
      ])

      clearTimeout(timeoutId)
      const exitCode = await proc.exited

      if (proc.killed) {
        return { success: false, output: stdout + stderr, error: `Command timeout after ${timeout}ms` }
      }

      const output = (stdout + stderr).trim()

      return exitCode === 0
        ? { success: true, output }
        : { success: false, output, error: `Exit code: ${exitCode}` }
    } catch (err) {
      return { success: false, output: '', error: String(err) }
    }
  },
})
```

- [ ] **Step 4: 运行测试确认通过**

```bash
cd packages/server && bun test src/engine/tools/bash/bashTool.test.ts
```

Expected: ALL PASS.

- [ ] **Step 5: Commit**

```bash
git add packages/server/src/engine/tools/bash/
git commit -m "feat: add BashTool for shell command execution"
```

---

### Task 6: LLM API 层

**Files:**
- Create: `packages/server/src/engine/api/types.ts`
- Create: `packages/server/src/engine/api/anthropic.ts`
- Create: `packages/server/src/engine/api/openai-compat.ts`
- Create: `packages/server/src/engine/api/factory.ts`
- Test: `packages/server/src/engine/api/factory.test.ts`

- [ ] **Step 1: 写 API 工厂测试**

`packages/server/src/engine/api/factory.test.ts`:

```typescript
import { describe, it, expect } from 'bun:test'
import { createLLMClient } from './factory.js'

describe('createLLMClient', () => {
  it('creates an anthropic client', () => {
    const client = createLLMClient({
      provider: 'anthropic',
      apiKey: 'test-key',
      model: 'claude-sonnet-4-20250514',
    })
    expect(client.provider).toBe('anthropic')
    expect(client.model).toBe('claude-sonnet-4-20250514')
  })

  it('creates an openai-compat client', () => {
    const client = createLLMClient({
      provider: 'openai-compat',
      apiKey: 'test-key',
      baseUrl: 'https://api.example.com/v1',
      model: 'gpt-4o-mini',
    })
    expect(client.provider).toBe('openai-compat')
  })

  it('throws for unknown provider', () => {
    expect(() =>
      createLLMClient({ provider: 'unknown' as any, apiKey: 'x', model: 'x' })
    ).toThrow()
  })
})
```

- [ ] **Step 2: 运行测试确认失败**

```bash
cd packages/server && bun test src/engine/api/factory.test.ts
```

- [ ] **Step 3: 实现 API 类型**

`packages/server/src/engine/api/types.ts`:

```typescript
import type { Message, ToolCall, LLMResponse } from '@nexora/shared'

export interface LLMClientConfig {
  provider: 'anthropic' | 'openai-compat'
  apiKey: string
  baseUrl?: string
  model: string
  maxRetries?: number
}

export interface LLMClient {
  provider: string
  model: string
  chat(params: ChatParams): Promise<LLMResponse>
}

export interface ToolDefinition {
  name: string
  description: string
  input_schema: Record<string, unknown>
}

export interface ChatParams {
  messages: Message[]
  systemPrompt?: string
  tools?: ToolDefinition[]
  maxTokens?: number
  temperature?: number
}
```

- [ ] **Step 4: 实现 Anthropic 客户端**

`packages/server/src/engine/api/anthropic.ts`:

```typescript
import Anthropic from '@anthropic-ai/sdk'
import type { LLMClient, LLMClientConfig, ChatParams } from './types.js'
import type { LLMResponse, ToolCall } from '@nexora/shared'

export function createAnthropicClient(config: LLMClientConfig): LLMClient {
  const client = new Anthropic({
    apiKey: config.apiKey,
    baseURL: config.baseUrl,
    maxRetries: config.maxRetries ?? 3,
  })

  return {
    provider: 'anthropic',
    model: config.model,

    async chat(params: ChatParams): Promise<LLMResponse> {
      const apiMessages = params.messages.map((m) => ({
        role: m.role === 'user' || m.role === 'tool' ? ('user' as const) : ('assistant' as const),
        content: m.role === 'tool'
          ? [{ type: 'tool_result' as const, tool_use_id: m.toolCallId!, content: m.content }]
          : m.content,
      }))

      const response = await client.messages.create({
        model: config.model,
        max_tokens: params.maxTokens ?? 4096,
        temperature: params.temperature,
        system: params.systemPrompt,
        messages: apiMessages,
        tools: params.tools?.map((t) => ({
          name: t.name,
          description: t.description,
          input_schema: t.input_schema as Anthropic.Tool.InputSchema,
        })),
      })

      const textBlocks = response.content.filter((b) => b.type === 'text')
      const toolBlocks = response.content.filter((b) => b.type === 'tool_use')

      const toolCalls: ToolCall[] = toolBlocks.map((b) => ({
        id: (b as any).id,
        name: (b as any).name,
        input: (b as any).input as Record<string, unknown>,
      }))

      return {
        content: textBlocks.map((b) => (b as any).text).join(''),
        toolCalls: toolCalls.length > 0 ? toolCalls : undefined,
        usage: {
          inputTokens: response.usage.input_tokens,
          outputTokens: response.usage.output_tokens,
        },
        model: response.model,
        finishReason: response.stop_reason ?? 'end_turn',
      }
    },
  }
}
```

- [ ] **Step 5: 实现 OpenAI 兼容客户端**

`packages/server/src/engine/api/openai-compat.ts`:

```typescript
import type { LLMClient, LLMClientConfig, ChatParams } from './types.js'
import type { LLMResponse, ToolCall } from '@nexora/shared'

export function createOpenAICompatClient(config: LLMClientConfig): LLMClient {
  const baseUrl = config.baseUrl ?? 'https://api.openai.com/v1'

  return {
    provider: 'openai-compat',
    model: config.model,

    async chat(params: ChatParams): Promise<LLMResponse> {
      const messages: any[] = []

      if (params.systemPrompt) {
        messages.push({ role: 'system', content: params.systemPrompt })
      }

      for (const m of params.messages) {
        messages.push({ role: m.role, content: m.content, tool_call_id: m.toolCallId })
      }

      const body: any = {
        model: config.model,
        messages,
        max_tokens: params.maxTokens ?? 4096,
        temperature: params.temperature,
      }

      if (params.tools?.length) {
        body.tools = params.tools.map((t) => ({
          type: 'function',
          function: { name: t.name, description: t.description, parameters: t.input_schema },
        }))
      }

      const res = await fetch(`${baseUrl}/chat/completions`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${config.apiKey}`,
        },
        body: JSON.stringify(body),
      })

      if (!res.ok) {
        throw new Error(`OpenAI API error: ${res.status} ${await res.text()}`)
      }

      const data = await res.json() as any
      const choice = data.choices[0]

      const toolCalls: ToolCall[] = (choice.message.tool_calls ?? []).map((tc: any) => ({
        id: tc.id,
        name: tc.function.name,
        input: JSON.parse(tc.function.arguments),
      }))

      return {
        content: choice.message.content ?? '',
        toolCalls: toolCalls.length > 0 ? toolCalls : undefined,
        usage: {
          inputTokens: data.usage?.prompt_tokens ?? 0,
          outputTokens: data.usage?.completion_tokens ?? 0,
        },
        model: data.model,
        finishReason: choice.finish_reason,
      }
    },
  }
}
```

- [ ] **Step 6: 实现工厂函数**

`packages/server/src/engine/api/factory.ts`:

```typescript
import type { LLMClientConfig, LLMClient } from './types.js'
import { createAnthropicClient } from './anthropic.js'
import { createOpenAICompatClient } from './openai-compat.js'

export function createLLMClient(config: LLMClientConfig): LLMClient {
  switch (config.provider) {
    case 'anthropic':
      return createAnthropicClient(config)
    case 'openai-compat':
      return createOpenAICompatClient(config)
    default:
      throw new Error(`Unknown LLM provider: ${config.provider}`)
  }
}

export type { LLMClient, LLMClientConfig, ChatParams, ToolDefinition } from './types.js'
```

- [ ] **Step 7: 运行测试确认通过**

```bash
cd packages/server && bun test src/engine/api/factory.test.ts
```

Expected: ALL PASS.

- [ ] **Step 8: Commit**

```bash
git add packages/server/src/engine/api/
git commit -m "feat: add LLM API layer with Anthropic and OpenAI-compat providers"
```

---

### Task 7: 最小 QueryEngine

**Files:**
- Create: `packages/server/src/engine/query/queryEngine.ts`
- Create: `packages/server/src/engine/query/types.ts`
- Test: `packages/server/src/engine/query/queryEngine.test.ts`

- [ ] **Step 1: 写 QueryEngine 测试**

`packages/server/src/engine/query/queryEngine.test.ts`:

```typescript
import { describe, it, expect } from 'bun:test'
import { z } from 'zod'
import { QueryEngine } from './queryEngine.js'
import { buildTool } from '../tools/buildTool.js'
import type { LLMClient, ChatParams } from '../api/types.js'
import type { LLMResponse } from '@nexora/shared'

// Mock LLM client that returns fixed responses
function createMockClient(responses: LLMResponse[]): LLMClient {
  let callIndex = 0
  return {
    provider: 'mock',
    model: 'mock-model',
    async chat(_params: ChatParams): Promise<LLMResponse> {
      return responses[callIndex++] ?? responses[responses.length - 1]
    },
  }
}

describe('QueryEngine', () => {
  it('returns text response for simple message', async () => {
    const client = createMockClient([
      { content: 'Hello!', usage: { inputTokens: 10, outputTokens: 5 }, model: 'mock', finishReason: 'end_turn' },
    ])

    const engine = new QueryEngine({ client, tools: [], systemPrompt: '' })
    const result = await engine.run([{ role: 'user', content: 'Hi' }])

    expect(result.content).toBe('Hello!')
    expect(result.usage.outputTokens).toBe(5)
  })

  it('executes tool calls in a loop', async () => {
    const echoTool = buildTool({
      name: 'echo',
      description: 'Echoes text',
      inputSchema: z.object({ text: z.string() }),
      call: async ({ text }) => ({ success: true, output: `Echo: ${text}` }),
    })

    const client = createMockClient([
      // First call: LLM wants to use the tool
      {
        content: '',
        toolCalls: [{ id: 'call-1', name: 'echo', input: { text: 'test' } }],
        usage: { inputTokens: 20, outputTokens: 10 },
        model: 'mock',
        finishReason: 'tool_use',
      },
      // Second call: LLM responds with final text
      {
        content: 'The echo said: Echo: test',
        usage: { inputTokens: 30, outputTokens: 15 },
        model: 'mock',
        finishReason: 'end_turn',
      },
    ])

    const engine = new QueryEngine({ client, tools: [echoTool], systemPrompt: '' })
    const result = await engine.run([{ role: 'user', content: 'Echo test' }])

    expect(result.content).toBe('The echo said: Echo: test')
    expect(result.toolResults).toHaveLength(1)
    expect(result.toolResults[0].output).toBe('Echo: test')
  })

  it('respects max tool rounds', async () => {
    const tool = buildTool({
      name: 'infinite',
      description: 'Always called',
      inputSchema: z.object({}),
      call: async () => ({ success: true, output: 'ok' }),
    })

    // LLM always wants to call the tool
    const client = createMockClient([
      {
        content: '',
        toolCalls: [{ id: 'c', name: 'infinite', input: {} }],
        usage: { inputTokens: 10, outputTokens: 5 },
        model: 'mock',
        finishReason: 'tool_use',
      },
    ])

    const engine = new QueryEngine({ client, tools: [tool], systemPrompt: '', maxToolRounds: 3 })
    const result = await engine.run([{ role: 'user', content: 'go' }])

    // Should stop after maxToolRounds
    expect(result.toolResults.length).toBeLessThanOrEqual(3)
  })
})
```

- [ ] **Step 2: 运行测试确认失败**

```bash
cd packages/server && bun test src/engine/query/queryEngine.test.ts
```

- [ ] **Step 3: 实现 QueryEngine 类型**

`packages/server/src/engine/query/types.ts`:

```typescript
import type { Message, ToolCall } from '@nexora/shared'
import type { LLMClient } from '../api/types.js'
import type { Tool, ToolResult } from '../tools/types.js'

export interface QueryEngineConfig {
  client: LLMClient
  tools: Tool[]
  systemPrompt: string
  maxToolRounds?: number
  onToolCall?: (toolName: string, input: Record<string, unknown>) => void
  onToolResult?: (toolName: string, result: ToolResult) => void
  onLLMChunk?: (content: string) => void
}

export interface QueryResult {
  content: string
  messages: Message[]
  toolResults: ToolResult[]
  usage: { inputTokens: number; outputTokens: number }
}
```

- [ ] **Step 4: 实现 QueryEngine**

`packages/server/src/engine/query/queryEngine.ts`:

```typescript
import type { Message, ToolCall } from '@nexora/shared'
import type { QueryEngineConfig, QueryResult } from './types.js'
import type { Tool, ToolResult } from '../tools/types.js'

export class QueryEngine {
  private config: Required<QueryEngineConfig>
  private toolMap: Map<string, Tool>

  constructor(config: QueryEngineConfig) {
    this.config = {
      maxToolRounds: 20,
      onToolCall: () => {},
      onToolResult: () => {},
      onLLMChunk: () => {},
      ...config,
    }
    this.toolMap = new Map(config.tools.map((t) => [t.name, t]))
  }

  async run(initialMessages: Message[]): Promise<QueryResult> {
    const messages: Message[] = [...initialMessages]
    const allToolResults: ToolResult[] = []
    let totalInputTokens = 0
    let totalOutputTokens = 0
    let round = 0

    const toolDefs = this.config.tools.map((t) => t.toJSON())

    while (round < this.config.maxToolRounds) {
      const response = await this.config.client.chat({
        messages,
        systemPrompt: this.config.systemPrompt,
        tools: toolDefs.length > 0 ? toolDefs : undefined,
      })

      totalInputTokens += response.usage.inputTokens
      totalOutputTokens += response.usage.outputTokens

      // If no tool calls, we're done
      if (!response.toolCalls || response.toolCalls.length === 0) {
        if (response.content) {
          messages.push({ role: 'assistant', content: response.content })
        }
        return {
          content: response.content,
          messages,
          toolResults: allToolResults,
          usage: { inputTokens: totalInputTokens, outputTokens: totalOutputTokens },
        }
      }

      // Add assistant message with tool calls indication
      messages.push({
        role: 'assistant',
        content: response.content || `[Calling ${response.toolCalls.map((tc) => tc.name).join(', ')}]`,
      })

      // Execute each tool call
      for (const toolCall of response.toolCalls) {
        this.config.onToolCall(toolCall.name, toolCall.input)

        const tool = this.toolMap.get(toolCall.name)
        let result: ToolResult

        if (!tool) {
          result = { success: false, output: '', error: `Unknown tool: ${toolCall.name}` }
        } else {
          try {
            const parsed = tool.inputSchema.parse(toolCall.input)
            result = await tool.call(parsed)
          } catch (err) {
            result = { success: false, output: '', error: String(err) }
          }
        }

        this.config.onToolResult(toolCall.name, result)
        allToolResults.push(result)

        messages.push({
          role: 'tool',
          content: result.output || result.error || '',
          toolCallId: toolCall.id,
        })
      }

      round++
    }

    // Max rounds reached
    return {
      content: '[Max tool rounds reached]',
      messages,
      toolResults: allToolResults,
      usage: { inputTokens: totalInputTokens, outputTokens: totalOutputTokens },
    }
  }
}
```

- [ ] **Step 5: 运行测试确认通过**

```bash
cd packages/server && bun test src/engine/query/queryEngine.test.ts
```

Expected: ALL PASS.

- [ ] **Step 6: Commit**

```bash
git add packages/server/src/engine/query/
git commit -m "feat: add minimal QueryEngine with tool loop"
```

---

## Chunk 3: Agent 系统 + Web Server + Chat API

实现 Agent YAML 加载、Agent 注册表、Hono 路由、WebSocket、Chat 页面。完成后可以通过 Web 页面和 AI 对话。

### Task 8: Agent 注册表 + YAML 加载

**Files:**
- Create: `packages/server/src/agent/registry.ts`
- Create: `packages/server/src/agent/loader.ts`
- Create: `agents/router.yaml`
- Create: `agents/code-assistant.yaml`
- Test: `packages/server/src/agent/registry.test.ts`

- [ ] **Step 1: 写 Agent 注册表测试**

`packages/server/src/agent/registry.test.ts`:

```typescript
import { describe, it, expect } from 'bun:test'
import { AgentRegistry } from './registry.js'

describe('AgentRegistry', () => {
  it('registers and retrieves an agent', () => {
    const registry = new AgentRegistry()
    registry.register({
      name: 'router',
      description: 'Routes messages',
      model: 'cheap',
      tools: ['AgentTool'],
      memoryScope: 'global',
      maxToolRounds: 20,
      maxDepth: 5,
      autoUpgrade: false,
    })

    const agent = registry.get('router')
    expect(agent).toBeDefined()
    expect(agent!.name).toBe('router')
    expect(agent!.model).toBe('cheap')
  })

  it('lists all agents', () => {
    const registry = new AgentRegistry()
    registry.register({ name: 'a', description: '', model: 'cheap', tools: [], memoryScope: 'global', maxToolRounds: 20, maxDepth: 5, autoUpgrade: false })
    registry.register({ name: 'b', description: '', model: 'expensive', tools: [], memoryScope: 'project', maxToolRounds: 20, maxDepth: 5, autoUpgrade: false })

    expect(registry.list()).toHaveLength(2)
  })

  it('returns undefined for unknown agent', () => {
    const registry = new AgentRegistry()
    expect(registry.get('nonexistent')).toBeUndefined()
  })
})
```

- [ ] **Step 2: 运行测试确认失败**

```bash
cd packages/server && bun test src/agent/registry.test.ts
```

- [ ] **Step 3: 实现 AgentRegistry**

`packages/server/src/agent/registry.ts`:

```typescript
import type { AgentConfig } from '@nexora/shared'

export class AgentRegistry {
  private agents = new Map<string, AgentConfig>()

  register(config: AgentConfig) {
    this.agents.set(config.name, config)
  }

  get(name: string): AgentConfig | undefined {
    return this.agents.get(name)
  }

  list(): AgentConfig[] {
    return Array.from(this.agents.values())
  }

  has(name: string): boolean {
    return this.agents.has(name)
  }
}
```

- [ ] **Step 4: 实现 YAML Agent 加载器**

`packages/server/src/agent/loader.ts`:

```typescript
import { readdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { parse as parseYaml } from 'yaml'
import { AgentConfigSchema } from '@nexora/shared'
import { AgentRegistry } from './registry.js'

export async function loadAgentsFromDir(dir: string, registry: AgentRegistry): Promise<void> {
  let entries: string[]
  try {
    entries = await readdir(dir).then((files) => files.filter((f) => f.endsWith('.yaml') || f.endsWith('.yml')))
  } catch {
    console.warn(`Agent definitions directory not found: ${dir}`)
    return
  }

  for (const file of entries) {
    const raw = await readFile(join(dir, file), 'utf-8')
    const parsed = parseYaml(raw)
    const config = AgentConfigSchema.parse(parsed)
    registry.register(config)
    console.log(`Loaded agent: ${config.name}`)
  }
}
```

- [ ] **Step 5: 创建 Agent YAML 定义**

`agents/router.yaml`:

```yaml
name: router
description: "接收用户消息，分析意图，分派到合适的工作流或 Agent。能处理简单问题则直接回答。"
model: cheap
tools:
  - AgentTool
  - WorkflowTool
memoryScope: global
systemPrompt: |
  你是 Nexora AI 工作站的路由器。你的职责是：
  1. 理解用户的意图
  2. 如果是简单问题（闲聊、翻译、常识），直接回答
  3. 如果是需要执行的任务，通过 AgentTool 分派给合适的 Agent
  4. 用中文回复
```

`agents/code-assistant.yaml`:

```yaml
name: code-assistant
description: "编写代码、分析问题、重构、调试"
model: cheap
autoUpgrade: true
tools:
  - BashTool
  - FileReadTool
  - FileWriteTool
  - GrepTool
  - GlobTool
  - WebFetchTool
  - AgentTool
memoryScope: project
systemPrompt: |
  你是一个代码助手。你的职责是帮助用户编写和分析代码。
  使用提供的工具来读写文件、搜索代码、执行命令。
  用中文回复。
```

- [ ] **Step 6: 运行测试确认通过**

```bash
cd packages/server && bun test src/agent/registry.test.ts
```

Expected: ALL PASS.

- [ ] **Step 7: Commit**

```bash
git add packages/server/src/agent/ agents/
git commit -m "feat: add Agent registry with YAML loader"
```

---

### Task 9: Hono 路由 + Chat API + WebSocket

**Files:**
- Create: `packages/server/src/routes/chat.ts`
- Create: `packages/server/src/routes/ws.ts`
- Create: `packages/server/src/services/chatService.ts`
- Modify: `packages/server/src/index.ts`
- Test: `packages/server/src/routes/chat.test.ts`

- [ ] **Step 1: 写 Chat API 测试**

`packages/server/src/routes/chat.test.ts`:

```typescript
import { describe, it, expect } from 'bun:test'
import { app } from '../index.js'

describe('Chat API', () => {
  it('GET /api/chat/conversations returns empty list', async () => {
    const res = await app.request('/api/chat/conversations')
    expect(res.status).toBe(200)
    const data = await res.json()
    expect(data).toEqual([])
  })

  it('POST /api/chat/conversations creates a conversation', async () => {
    const res = await app.request('/api/chat/conversations', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ title: 'Test Chat' }),
    })
    expect(res.status).toBe(200)
    const data = await res.json() as any
    expect(data.title).toBe('Test Chat')
    expect(data.id).toBeDefined()
  })
})
```

- [ ] **Step 2: 运行测试确认失败**

```bash
cd packages/server && bun test src/routes/chat.test.ts
```

- [ ] **Step 3: 实现 ChatService**

`packages/server/src/services/chatService.ts`:

```typescript
import { ConversationStore } from '../storage/conversation.js'
import { getConversationsDir } from '../storage/paths.js'

export class ChatService {
  private store: ConversationStore

  constructor(conversationsDir?: string) {
    this.store = new ConversationStore(conversationsDir ?? getConversationsDir())
  }

  listConversations() {
    return this.store.list()
  }

  createConversation(title?: string, project?: string) {
    return this.store.create(title, project)
  }

  getMessages(conversationId: string) {
    return this.store.getMessages(conversationId)
  }

  async addMessage(conversationId: string, role: string, content: string, toolCallId?: string) {
    return this.store.appendMessage(conversationId, { role, content, toolCallId })
  }
}
```

- [ ] **Step 4: 实现 Chat 路由**

`packages/server/src/routes/chat.ts`:

```typescript
import { Hono } from 'hono'
import { zValidator } from '@hono/zod-validator'
import { z } from 'zod'
import { ChatService } from '../services/chatService.js'

const chatService = new ChatService()

export const chatRoutes = new Hono()
  .get('/conversations', (c) => {
    return c.json(chatService.listConversations())
  })
  .post(
    '/conversations',
    zValidator('json', z.object({ title: z.string().optional(), projectId: z.string().optional() })),
    (c) => {
      const { title, projectId } = c.req.valid('json')
      return c.json(chatService.createConversation(title, projectId))
    },
  )
  .get('/conversations/:id/messages', (c) => {
    const id = c.req.param('id')
    return c.json(chatService.getMessages(id))
  })
  .post(
    '/conversations/:id/messages',
    zValidator('json', z.object({ content: z.string() })),
    (c) => {
      const conversationId = c.req.param('id')
      const { content } = c.req.valid('json')

      // Save user message
      chatService.addMessage(conversationId, 'user', content)

      // TODO: Route through Agent system, for now echo
      const reply = chatService.addMessage(conversationId, 'assistant', `[Echo] ${content}`)

      return c.json(reply)
    },
  )

export type ChatRoutes = typeof chatRoutes
```

- [ ] **Step 5: 安装 hono zod-validator**

```bash
cd packages/server && bun add @hono/zod-validator
```

- [ ] **Step 6: 更新 server index.ts 挂载路由**

`packages/server/src/index.ts`:

```typescript
import { Hono } from 'hono'
import { cors } from 'hono/cors'
import { chatRoutes } from './routes/chat.js'

export const app = new Hono()

app.use('*', cors())
app.get('/health', (c) => c.json({ status: 'ok', version: '0.1.0' }))
app.route('/api/chat', chatRoutes)

const port = Number(process.env.PORT ?? 3000)
console.log(`Nexora server starting on port ${port}`)

export default {
  port,
  fetch: app.fetch,
}
```

- [ ] **Step 7: 运行测试确认通过**

```bash
cd packages/server && bun test src/routes/chat.test.ts
```

Expected: ALL PASS.

- [ ] **Step 8: Commit**

```bash
git add packages/server/src/
git commit -m "feat: add Chat API routes with ChatService"
```

---

### Task 10: Web Chat 页面（最小可用）

**Files:**
- Create: `packages/web/src/pages/chat/ChatPage.tsx`
- Create: `packages/web/src/hooks/useChat.ts`
- Create: `packages/web/src/components/Layout.tsx`
- Modify: `packages/web/src/main.tsx`

- [ ] **Step 1: 实现 useChat hook**

`packages/web/src/hooks/useChat.ts`:

```typescript
import { useState, useCallback } from 'react'

interface Message {
  id: string
  role: string
  content: string
  createdAt: string
}

interface Conversation {
  id: string
  title: string
}

const API_BASE = '/api/chat'

export function useChat() {
  const [conversations, setConversations] = useState<Conversation[]>([])
  const [currentConv, setCurrentConv] = useState<Conversation | null>(null)
  const [messages, setMessages] = useState<Message[]>([])
  const [loading, setLoading] = useState(false)

  const fetchConversations = useCallback(async () => {
    const res = await fetch(`${API_BASE}/conversations`)
    setConversations(await res.json())
  }, [])

  const createConversation = useCallback(async (title?: string) => {
    const res = await fetch(`${API_BASE}/conversations`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ title }),
    })
    const conv = await res.json()
    setCurrentConv(conv)
    setMessages([])
    await fetchConversations()
    return conv
  }, [fetchConversations])

  const selectConversation = useCallback(async (conv: Conversation) => {
    setCurrentConv(conv)
    const res = await fetch(`${API_BASE}/conversations/${conv.id}/messages`)
    setMessages(await res.json())
  }, [])

  const sendMessage = useCallback(async (content: string) => {
    if (!currentConv) return
    setLoading(true)

    // Optimistic user message
    const userMsg: Message = { id: crypto.randomUUID(), role: 'user', content, createdAt: new Date().toISOString() }
    setMessages((prev) => [...prev, userMsg])

    try {
      const res = await fetch(`${API_BASE}/conversations/${currentConv.id}/messages`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ content }),
      })
      const reply = await res.json()
      setMessages((prev) => [...prev, reply])
    } finally {
      setLoading(false)
    }
  }, [currentConv])

  return { conversations, currentConv, messages, loading, fetchConversations, createConversation, selectConversation, sendMessage }
}
```

- [ ] **Step 2: 实现 Layout 组件**

`packages/web/src/components/Layout.tsx`:

```tsx
import React from 'react'

export function Layout({ children }: { children: React.ReactNode }) {
  return (
    <div style={{ display: 'flex', height: '100vh', fontFamily: 'system-ui, sans-serif' }}>
      {children}
    </div>
  )
}
```

- [ ] **Step 3: 实现 ChatPage**

`packages/web/src/pages/chat/ChatPage.tsx`:

```tsx
import React, { useEffect, useState, useRef } from 'react'
import { useChat } from '../../hooks/useChat.js'

export function ChatPage() {
  const { conversations, currentConv, messages, loading, fetchConversations, createConversation, selectConversation, sendMessage } = useChat()
  const [input, setInput] = useState('')
  const bottomRef = useRef<HTMLDivElement>(null)

  useEffect(() => { fetchConversations() }, [fetchConversations])
  useEffect(() => { bottomRef.current?.scrollIntoView({ behavior: 'smooth' }) }, [messages])

  const handleSend = () => {
    if (!input.trim() || loading) return
    sendMessage(input.trim())
    setInput('')
  }

  return (
    <>
      {/* Sidebar */}
      <div style={{ width: 260, borderRight: '1px solid #e5e5e5', display: 'flex', flexDirection: 'column', background: '#fafafa' }}>
        <div style={{ padding: 16 }}>
          <button onClick={() => createConversation()} style={{ width: '100%', padding: '8px 16px', cursor: 'pointer' }}>
            + 新对话
          </button>
        </div>
        <div style={{ flex: 1, overflow: 'auto' }}>
          {conversations.map((conv: any) => (
            <div
              key={conv.id}
              onClick={() => selectConversation(conv)}
              style={{
                padding: '12px 16px',
                cursor: 'pointer',
                background: currentConv?.id === conv.id ? '#e3f2fd' : 'transparent',
              }}
            >
              {conv.title}
            </div>
          ))}
        </div>
      </div>

      {/* Main */}
      <div style={{ flex: 1, display: 'flex', flexDirection: 'column' }}>
        {/* Messages */}
        <div style={{ flex: 1, overflow: 'auto', padding: 20 }}>
          {!currentConv && <div style={{ color: '#999', textAlign: 'center', marginTop: 100 }}>选择或创建一个对话</div>}
          {messages.map((msg: any) => (
            <div key={msg.id} style={{ marginBottom: 16, textAlign: msg.role === 'user' ? 'right' : 'left' }}>
              <div
                style={{
                  display: 'inline-block',
                  padding: '8px 16px',
                  borderRadius: 12,
                  background: msg.role === 'user' ? '#1890ff' : '#f0f0f0',
                  color: msg.role === 'user' ? '#fff' : '#333',
                  maxWidth: '70%',
                  whiteSpace: 'pre-wrap',
                }}
              >
                {msg.content}
              </div>
            </div>
          ))}
          <div ref={bottomRef} />
        </div>

        {/* Input */}
        {currentConv && (
          <div style={{ padding: 16, borderTop: '1px solid #e5e5e5', display: 'flex', gap: 8 }}>
            <input
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && !e.shiftKey && handleSend()}
              placeholder="输入消息..."
              disabled={loading}
              style={{ flex: 1, padding: '8px 12px', border: '1px solid #d9d9d9', borderRadius: 8, outline: 'none' }}
            />
            <button onClick={handleSend} disabled={loading} style={{ padding: '8px 24px', cursor: 'pointer' }}>
              {loading ? '...' : '发送'}
            </button>
          </div>
        )}
      </div>
    </>
  )
}
```

- [ ] **Step 4: 更新 main.tsx 挂载 ChatPage**

`packages/web/src/main.tsx`:

```tsx
import React from 'react'
import { createRoot } from 'react-dom/client'
import { Layout } from './components/Layout.js'
import { ChatPage } from './pages/chat/ChatPage.js'

function App() {
  return (
    <Layout>
      <ChatPage />
    </Layout>
  )
}

createRoot(document.getElementById('root')!).render(<App />)
```

- [ ] **Step 5: 手动验证端到端**

启动 server:
```bash
bun run dev
```

启动 web (另一个终端):
```bash
bun run dev:web
```

打开 `http://localhost:5173`:
- 点击"+ 新对话"
- 输入消息，发送
- 应看到 `[Echo] 你的消息` 的回复

- [ ] **Step 6: Commit**

```bash
git add packages/web/
git commit -m "feat: add Web Chat page with conversation management"
```

---

## Chunk 4: 接入真实 LLM（连接 Agent 到 Chat）

将 Chat API 的 echo 替换为真正的 Agent 执行：Router Agent 接收消息 → QueryEngine 调用 LLM → 工具执行 → 流式返回结果。

### Task 11: 集成 Agent 到 Chat 流程

**Files:**
- Create: `packages/server/src/services/agentExecutor.ts`
- Create: `packages/server/src/engine/tools/registry.ts`
- Modify: `packages/server/src/routes/chat.ts`
- Modify: `packages/server/src/index.ts`

- [ ] **Step 1: 实现工具注册表**

`packages/server/src/engine/tools/registry.ts`:

```typescript
import type { Tool } from './types.js'

export class ToolRegistry {
  private tools = new Map<string, Tool>()

  register(tool: Tool) {
    this.tools.set(tool.name, tool)
  }

  get(name: string): Tool | undefined {
    return this.tools.get(name)
  }

  getAll(): Tool[] {
    return Array.from(this.tools.values())
  }

  getByNames(names: string[]): Tool[] {
    return names.map((n) => this.tools.get(n)).filter(Boolean) as Tool[]
  }
}
```

- [ ] **Step 2: 实现 AgentExecutor**

`packages/server/src/services/agentExecutor.ts`:

```typescript
import type { AgentConfig } from '@nexora/shared'
import type { Message } from '@nexora/shared'
import { QueryEngine } from '../engine/query/queryEngine.js'
import type { LLMClient } from '../engine/api/types.js'
import { ToolRegistry } from '../engine/tools/registry.js'

export interface AgentExecutorDeps {
  cheapClient: LLMClient
  expensiveClient: LLMClient
  toolRegistry: ToolRegistry
}

export class AgentExecutor {
  constructor(private deps: AgentExecutorDeps) {}

  async execute(
    agentConfig: AgentConfig,
    messages: Message[],
    callbacks?: {
      onToolCall?: (name: string, input: Record<string, unknown>) => void
      onToolResult?: (name: string, result: any) => void
    },
  ) {
    const client = agentConfig.model === 'expensive'
      ? this.deps.expensiveClient
      : this.deps.cheapClient

    const tools = this.deps.toolRegistry.getByNames(agentConfig.tools)

    const engine = new QueryEngine({
      client,
      tools,
      systemPrompt: agentConfig.systemPrompt ?? agentConfig.description,
      maxToolRounds: agentConfig.maxToolRounds,
      onToolCall: callbacks?.onToolCall,
      onToolResult: callbacks?.onToolResult,
    })

    return engine.run(messages)
  }
}
```

- [ ] **Step 3: 更新 Chat 路由使用真实 Agent**

修改 `packages/server/src/routes/chat.ts` 中 POST messages 的处理：将 echo 替换为调用 AgentExecutor。

```typescript
// 在 POST /conversations/:id/messages 中:
// 1. 保存用户消息
// 2. 获取对话历史
// 3. 通过 agentExecutor.execute(routerConfig, history) 获取回复
// 4. 保存 assistant 消息
// 5. 返回
```

（具体实现需要将 agentExecutor 实例通过 Hono context 或模块级变量传入。）

- [ ] **Step 4: 更新 index.ts 初始化完整启动流程**

```typescript
// 1. 初始化数据库
// 2. 创建 LLM 客户端 (cheap + expensive)
// 3. 注册内置工具 (BashTool)
// 4. 加载 Agent YAML 定义
// 5. 创建 AgentExecutor
// 6. 挂载路由
// 7. 启动服务
```

- [ ] **Step 5: 添加 .env 配置支持**

创建 `.env.example`:

```bash
# LLM Configuration
NEXORA_CHEAP_PROVIDER=openai-compat
NEXORA_CHEAP_API_KEY=your-key
NEXORA_CHEAP_BASE_URL=https://api.example.com/v1
NEXORA_CHEAP_MODEL=gpt-4o-mini

NEXORA_EXPENSIVE_PROVIDER=anthropic
NEXORA_EXPENSIVE_API_KEY=your-key
NEXORA_EXPENSIVE_MODEL=claude-sonnet-4-20250514

# Server
PORT=3000
NEXORA_DB_PATH=./nexora.db
```

- [ ] **Step 6: 端到端验证**

配置 `.env`，启动 server 和 web，在 Chat 页面发送消息，应能获得真实 LLM 回复。

- [ ] **Step 7: Commit**

```bash
git add .
git commit -m "feat: integrate Agent executor into Chat API with real LLM"
```

---

> **注意**：以上是 Chunk 1-4 的详细计划，覆盖了从零到可以和 AI 对话的完整 MVP。后续 Chunk 将在 MVP 验证后继续：
>
> - **Chunk 5**: 更多内置工具（FileRead, FileWrite, Grep, Glob）+ AgentTool
> - **Chunk 6**: 记忆系统（三级记忆 + FTS5 检索 + 上下文注入）
> - **Chunk 7**: 工作流引擎（YAML 解析 + 步骤执行 + 异常修复）
> - **Chunk 8**: 飞书集成（lark-cli 工具注册 + 事件监听）
> - **Chunk 9**: Web 管理台完善（Traces, Tools, Memory, Cost, Settings 页面）
> - **Chunk 10**: 沉淀系统 + 定时任务 + 模型自动升级
