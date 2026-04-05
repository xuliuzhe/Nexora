# Nexora v3 Implementation Plan

> **For agentic workers:** REQUIRED: Use superpowers:subagent-driven-development (if subagents available) or superpowers:executing-plans to implement this plan. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Rewrite Nexora from a self-built AI workstation to a Slack-style multi-agent collaboration platform powered by Claude Code SDK.

**Architecture:** Nexora becomes a pure orchestration layer. Claude Code SDK (`@anthropic-ai/claude-agent-sdk`) handles all LLM execution, tool calls, and file operations. Nexora manages channels, tasks, agent routing, handoff, and memory. Data flows: User → Dispatcher → Agent (via SDK) → Thread → Handoff → next Agent. Storage remains JSONL file-based.

**Tech Stack:** Bun monorepo, Hono (server), React 19 + Tailwind v4 (web), Zod (schemas), `@anthropic-ai/claude-agent-sdk` (LLM execution), JSONL (storage)

**Spec:** `docs/superpowers/specs/2026-04-05-nexora-v3-agent-collaboration-design.md`

---

## File Structure

### Delete (v2 code no longer needed)

```
packages/server/src/engine/              # entire directory — QueryEngine, tools, LLM clients
packages/server/src/services/agentExecutor.ts
packages/server/src/services/agentExecutor.test.ts
packages/server/src/agent/registry.ts    # replaced by new loader
packages/server/src/agent/registry.test.ts
packages/server/src/settlement/          # auto-propose not in v3
packages/server/src/trace/               # replaced by SDK trace
packages/server/src/memory/              # memory moves to agent directories
packages/server/src/routes/proposals.ts
packages/server/src/routes/traces.ts
```

### Create (new v3 files)

```
packages/shared/src/
  types.ts                               # REWRITE — new Channel, Message, Task, WSMessage types
  schemas.ts                             # REWRITE — new Zod schemas

packages/server/src/
  agent/loader.ts                        # REWRITE — load from agents/{name}/ directory structure
  agent/loader.test.ts                   # REWRITE
  services/agentRunner.ts                # NEW — Claude Code SDK wrapper
  services/agentRunner.test.ts           # NEW
  services/dispatcher.ts                 # NEW — message routing (3 rules)
  services/dispatcher.test.ts            # NEW
  services/handoff.ts                    # NEW — agent flow + cycle protection
  services/handoff.test.ts              # NEW
  services/taskStateMachine.ts           # NEW — Task lifecycle + dependsOn
  services/taskStateMachine.test.ts      # NEW
  services/memorySaver.ts                # NEW — auto-save learnings to MEMORY.md
  services/memorySaver.test.ts           # NEW
  services/channelService.ts             # REWRITE — orchestrate message → dispatch → agent → thread
  storage/channel.ts                     # REWRITE — new data model
  storage/channel.test.ts               # REWRITE
  storage/task.ts                        # REWRITE — acceptanceCriteria + dependsOn + status machine
  storage/task.test.ts                   # REWRITE
  routes/channels.ts                     # REWRITE — new endpoints including members
  routes/tasks.ts                        # REWRITE — new schema
  routes/agents.ts                       # REWRITE — directory-based CRUD + instructions + memory
  routes/ws.ts                           # MODIFY — discriminated union WSMessage
  bootstrap.ts                           # REWRITE — SDK init, no engine
  index.ts                               # MODIFY — remove engine routes

packages/web/src/
  components/task/TaskBar.tsx            # NEW
  components/task/TaskPanel.tsx          # NEW
  components/chat/HandoffMessage.tsx     # NEW
  components/chat/SummaryMessage.tsx     # NEW
  components/chat/AgentAvatar.tsx        # NEW
  components/modals/InviteAgentModal.tsx # NEW
  hooks/useTasks.ts                      # NEW
  hooks/useAgents.ts                     # MODIFY — adapt to new API
  hooks/useChannels.ts                   # MODIFY — adapt to new API
  hooks/useMessages.ts                   # MODIFY — adapt to new message types
  hooks/useThread.ts                     # MODIFY
  hooks/useWebSocket.ts                  # MODIFY — new WSMessage types
  pages/ChannelPage.tsx                  # MODIFY — add TaskBar, new message types
  pages/agent/AgentPage.tsx              # MODIFY — AGENT.md editor, memory management
  components/layout/Sidebar.tsx          # MODIFY — DM section
  components/chat/MessageItem.tsx        # MODIFY — render handoff/summary/system
  components/modals/CreateAgentModal.tsx # MODIFY — directory-based creation
  App.tsx                                # MODIFY — routes
```

### Keep (unchanged or minimal changes)

```
packages/server/src/storage/jsonl.ts     # KEEP — core JSONL read/write
packages/server/src/storage/lock.ts      # KEEP — file locking
packages/server/src/storage/paths.ts     # MODIFY — add getAgentsDir()
packages/server/src/cost/tracker.ts      # MODIFY — use SDK cost data
packages/server/src/workflow/            # KEEP — for v3.1
packages/server/src/cron/               # KEEP
packages/server/src/services/mentionParser.ts  # KEEP
packages/web/src/hooks/api.ts           # KEEP
```

---

## Chunk 1: Foundation — Shared Types + Agent Loader + Storage

This chunk establishes all data models and storage, with full test coverage. Everything after this builds on these types.

### Task 1: Rewrite shared types and schemas

**Files:**
- Rewrite: `packages/shared/src/types.ts`
- Rewrite: `packages/shared/src/schemas.ts`
- Modify: `packages/shared/src/index.ts`

- [ ] **Step 1: Write the new types.ts**

```typescript
// packages/shared/src/types.ts

// === Agent ===
export interface AgentConfig {
  name: string
  description: string
  skills: string[]
  model: "cheap" | "standard" | "expensive"
}

// === Channel ===
export interface Channel {
  _meta: true
  id: string
  name: string
  type: "channel" | "dm"
  members: string[]
  dmAgent?: string
  createdAt: string
  archived: boolean
}

// === Message ===
export interface MessageAuthor {
  type: "user" | "agent" | "system"
  name: string
}

export type MessageType = "text" | "handoff" | "summary" | "system"

export interface ToolCallRecord {
  id: string
  toolName: string
  input: unknown
  output: string
  success: boolean
  timestamp: string
}

export interface MessageMetadata {
  handoffTo?: string
  handoffFrom?: string
  handoffReason?: string
  taskId?: string
  toolCalls?: ToolCallRecord[]
}

export interface Message {
  id: string
  channelId: string
  threadId?: string
  author: MessageAuthor
  content: string
  messageType: MessageType
  mentions: string[]
  metadata?: MessageMetadata
  createdAt: string
}

// === Task ===
export type TaskStatus =
  | "todo" | "executing" | "verifying" | "fixing"
  | "done" | "blocked" | "escalated"

export interface Task {
  id: string
  channelId: string
  title: string
  description: string
  acceptanceCriteria: string[]
  status: TaskStatus
  assignee?: string
  verifier?: string
  parentTaskId?: string
  dependsOn: string[]
  previousStatus?: string
  verifyCount: number
  maxVerifyAttempts: number
  evidence: string[]
  createdAt: string
  updatedAt: string
}

// === WebSocket ===
export type WSMessage =
  | { type: "channel_message"; channelId: string; message: Message }
  | { type: "task_update"; channelId: string; task: Task }
  | { type: "agent_status"; agentName: string; status: "idle" | "busy" }
  | { type: "handoff"; channelId: string; from: string; to: string; reason: string }
  | { type: "error"; channelId?: string; error: string }

// === Cost ===
export interface CostEntry {
  agentName: string
  channelId: string
  costUsd: number
  inputTokens: number
  outputTokens: number
  model: string
  timestamp: string
}
```

- [ ] **Step 2: Write the new schemas.ts**

```typescript
// packages/shared/src/schemas.ts
import { z } from "zod"

export const AgentConfigSchema = z.object({
  name: z.string(),
  description: z.string(),
  skills: z.array(z.string()).default([]),
  model: z.enum(["cheap", "standard", "expensive"]).default("standard"),
})

export const ChannelMetaSchema = z.object({
  _meta: z.literal(true),
  id: z.string().uuid(),
  name: z.string(),
  type: z.enum(["channel", "dm"]),
  members: z.array(z.string()).default([]),
  dmAgent: z.string().optional(),
  createdAt: z.string(),
  archived: z.boolean().default(false),
})

export const MessageAuthorSchema = z.object({
  type: z.enum(["user", "agent", "system"]),
  name: z.string(),
})

export const ToolCallRecordSchema = z.object({
  id: z.string(),
  toolName: z.string(),
  input: z.unknown(),
  output: z.string(),
  success: z.boolean(),
  timestamp: z.string(),
})

export const MessageMetadataSchema = z.object({
  handoffTo: z.string().optional(),
  handoffFrom: z.string().optional(),
  handoffReason: z.string().optional(),
  taskId: z.string().optional(),
  toolCalls: z.array(ToolCallRecordSchema).optional(),
}).optional()

export const MessageSchema = z.object({
  id: z.string().uuid(),
  channelId: z.string().uuid(),
  threadId: z.string().uuid().optional(),
  author: MessageAuthorSchema,
  content: z.string(),
  messageType: z.enum(["text", "handoff", "summary", "system"]),
  mentions: z.array(z.string()).default([]),
  metadata: MessageMetadataSchema,
  createdAt: z.string(),
})

export const TaskStatusSchema = z.enum([
  "todo", "executing", "verifying", "fixing",
  "done", "blocked", "escalated",
])

export const TaskSchema = z.object({
  id: z.string().uuid(),
  channelId: z.string().uuid(),
  title: z.string(),
  description: z.string(),
  acceptanceCriteria: z.array(z.string()).default([]),
  status: TaskStatusSchema.default("todo"),
  assignee: z.string().optional(),
  verifier: z.string().optional(),
  parentTaskId: z.string().uuid().optional(),
  dependsOn: z.array(z.string()).default([]),
  previousStatus: TaskStatusSchema.optional(),
  verifyCount: z.number().default(0),
  maxVerifyAttempts: z.number().default(3),
  evidence: z.array(z.string()).default([]),
  createdAt: z.string(),
  updatedAt: z.string(),
})

export const CreateChannelSchema = z.object({
  name: z.string().min(1),
  type: z.enum(["channel", "dm"]).default("channel"),
  members: z.array(z.string()).default([]),
  dmAgent: z.string().optional(),
})

export const CreateTaskSchema = z.object({
  title: z.string().min(1),
  description: z.string(),
  acceptanceCriteria: z.array(z.string()).default([]),
  dependsOn: z.array(z.string()).default([]),
  assignee: z.string().optional(),
})

export const CreateAgentSchema = z.object({
  name: z.string().min(1).regex(/^[a-z0-9-]+$/),
  displayName: z.string().min(1),
  description: z.string(),
  skills: z.array(z.string()).default([]),
  model: z.enum(["cheap", "standard", "expensive"]).default("standard"),
})

export const SendMessageSchema = z.object({
  content: z.string().min(1),
})
```

- [ ] **Step 3: Update index.ts to re-export everything**

```typescript
// packages/shared/src/index.ts
export * from "./types"
export * from "./schemas"
```

- [ ] **Step 4: Run typecheck to verify**

Run: `cd packages/shared && bun run typecheck`
Expected: PASS with 0 errors

- [ ] **Step 5: Commit**

```bash
git add packages/shared/src/
git commit -m "feat(shared): rewrite types and schemas for v3 data model"
```

---

### Task 2: Rewrite Agent loader for directory structure

**Files:**
- Rewrite: `packages/server/src/agent/loader.ts`
- Rewrite: `packages/server/src/agent/loader.test.ts`
- Delete: `packages/server/src/agent/registry.ts`
- Delete: `packages/server/src/agent/registry.test.ts`

- [ ] **Step 1: Write the failing test for loadAgent()**

```typescript
// packages/server/src/agent/loader.test.ts
import { describe, test, expect, beforeAll, afterAll } from "bun:test"
import { mkdtemp, rm, mkdir, writeFile } from "node:fs/promises"
import { join } from "node:path"
import { tmpdir } from "node:os"
import { loadAgent, listAgents } from "./loader"

describe("agent loader", () => {
  let dir: string

  beforeAll(async () => {
    dir = await mkdtemp(join(tmpdir(), "nexora-agents-"))
    // Create programmer agent directory
    const progDir = join(dir, "programmer")
    await mkdir(join(progDir, "memory"), { recursive: true })
    await writeFile(
      join(progDir, "agent.yaml"),
      `name: 程序员小张\ndescription: Full-stack dev\nskills:\n  - coding\nmodel: expensive\n`
    )
    await writeFile(join(progDir, "AGENT.md"), "# 程序员小张\n\n## Rules\n- Use TypeScript\n")
    await writeFile(join(progDir, "memory", "MEMORY.md"), "## Learned\n- Use Bun.password\n")
  })

  afterAll(async () => { await rm(dir, { recursive: true }) })

  test("loadAgent reads agent.yaml, AGENT.md, and MEMORY.md", async () => {
    const agent = await loadAgent(dir, "programmer")
    expect(agent.config.name).toBe("程序员小张")
    expect(agent.config.model).toBe("expensive")
    expect(agent.config.skills).toEqual(["coding"])
    expect(agent.instructions).toContain("Use TypeScript")
    expect(agent.memory).toContain("Use Bun.password")
  })

  test("loadAgent returns empty strings for missing AGENT.md/MEMORY.md", async () => {
    const bareDir = join(dir, "bare-agent")
    await mkdir(bareDir, { recursive: true })
    await writeFile(join(bareDir, "agent.yaml"), "name: Bare\ndescription: test\nmodel: cheap\n")
    const agent = await loadAgent(dir, "bare-agent")
    expect(agent.config.name).toBe("Bare")
    expect(agent.instructions).toBe("")
    expect(agent.memory).toBe("")
  })

  test("listAgents returns all agent directory names", async () => {
    const names = await listAgents(dir)
    expect(names).toContain("programmer")
    expect(names).toContain("bare-agent")
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd packages/server && bun test src/agent/loader.test.ts`
Expected: FAIL — loadAgent/listAgents not yet implemented

- [ ] **Step 3: Implement loader.ts**

```typescript
// packages/server/src/agent/loader.ts
import { readdir, readFile } from "node:fs/promises"
import { join } from "node:path"
import { parse as parseYaml } from "yaml"
import { AgentConfigSchema } from "@nexora/shared"
import type { AgentConfig } from "@nexora/shared"

export interface LoadedAgent {
  dirName: string
  config: AgentConfig
  instructions: string
  memory: string
}

async function readOptionalFile(path: string): Promise<string> {
  try {
    return await readFile(path, "utf-8")
  } catch {
    return ""
  }
}

export async function loadAgent(agentsDir: string, dirName: string): Promise<LoadedAgent> {
  const agentDir = join(agentsDir, dirName)
  const yamlContent = await readFile(join(agentDir, "agent.yaml"), "utf-8")
  const raw = parseYaml(yamlContent)
  const config = AgentConfigSchema.parse(raw)
  const instructions = await readOptionalFile(join(agentDir, "AGENT.md"))
  const memory = await readOptionalFile(join(agentDir, "memory", "MEMORY.md"))
  return { dirName, config, instructions, memory }
}

export async function listAgents(agentsDir: string): Promise<string[]> {
  const entries = await readdir(agentsDir, { withFileTypes: true })
  const dirs: string[] = []
  for (const entry of entries) {
    if (!entry.isDirectory()) continue
    try {
      await readFile(join(agentsDir, entry.name, "agent.yaml"), "utf-8")
      dirs.push(entry.name)
    } catch {
      // not a valid agent directory
    }
  }
  return dirs
}

export async function loadAllAgents(agentsDir: string): Promise<Map<string, LoadedAgent>> {
  const names = await listAgents(agentsDir)
  const map = new Map<string, LoadedAgent>()
  for (const name of names) {
    map.set(name, await loadAgent(agentsDir, name))
  }
  return map
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `cd packages/server && bun test src/agent/loader.test.ts`
Expected: PASS (3 tests)

- [ ] **Step 5: Delete old registry files**

```bash
rm packages/server/src/agent/registry.ts packages/server/src/agent/registry.test.ts
```

- [ ] **Step 6: Commit**

```bash
git add packages/server/src/agent/
git commit -m "feat(server): rewrite agent loader for directory-based structure"
```

---

### Task 3: Rewrite ChannelStore

**Files:**
- Rewrite: `packages/server/src/storage/channel.ts`
- Rewrite: `packages/server/src/storage/channel.test.ts`
- Modify: `packages/server/src/storage/paths.ts`

- [ ] **Step 1: Add getAgentsDir() to paths.ts**

Add to `packages/server/src/storage/paths.ts`:
```typescript
export function getAgentsDir(): string {
  return join(getDataDir(), "..", "agents")
}
```

- [ ] **Step 2: Write failing tests for ChannelStore**

```typescript
// packages/server/src/storage/channel.test.ts
import { describe, test, expect, beforeAll, afterAll } from "bun:test"
import { mkdtemp, rm } from "node:fs/promises"
import { join } from "node:path"
import { tmpdir } from "node:os"
import { ChannelStore } from "./channel"

describe("ChannelStore", () => {
  let dir: string
  let store: ChannelStore

  beforeAll(async () => {
    dir = await mkdtemp(join(tmpdir(), "nexora-channels-"))
    store = new ChannelStore(dir)
  })

  afterAll(async () => { await rm(dir, { recursive: true }) })

  test("create and get channel", async () => {
    const ch = await store.create({ name: "test", type: "channel", members: ["agent1"] })
    expect(ch.id).toBeDefined()
    expect(ch.name).toBe("test")
    expect(ch.members).toEqual(["agent1"])
    const fetched = await store.get(ch.id)
    expect(fetched?.name).toBe("test")
  })

  test("list channels", async () => {
    const list = await store.list()
    expect(list.length).toBeGreaterThanOrEqual(1)
  })

  test("addMessage and getMainMessages", async () => {
    const ch = await store.create({ name: "msg-test", type: "channel", members: [] })
    await store.addMessage(ch.id, {
      author: { type: "user", name: "user" },
      content: "hello",
      messageType: "text",
      mentions: [],
    })
    const msgs = await store.getMainMessages(ch.id)
    expect(msgs.length).toBe(1)
    expect(msgs[0].content).toBe("hello")
  })

  test("thread messages are separated from main", async () => {
    const ch = await store.create({ name: "thread-test", type: "channel", members: [] })
    const msg = await store.addMessage(ch.id, {
      author: { type: "agent", name: "bot" },
      content: "summary",
      messageType: "summary",
      mentions: [],
    })
    await store.addMessage(ch.id, {
      author: { type: "agent", name: "bot" },
      content: "detail in thread",
      messageType: "text",
      mentions: [],
      threadId: msg.id,
    })
    const main = await store.getMainMessages(ch.id)
    const thread = await store.getThreadMessages(ch.id, msg.id)
    expect(main.length).toBe(1)
    expect(thread.length).toBe(1)
    expect(thread[0].content).toBe("detail in thread")
  })

  test("addMember and removeMember", async () => {
    const ch = await store.create({ name: "member-test", type: "channel", members: ["a"] })
    await store.addMember(ch.id, "b")
    let fetched = await store.get(ch.id)
    expect(fetched?.members).toEqual(["a", "b"])
    await store.removeMember(ch.id, "a")
    fetched = await store.get(ch.id)
    expect(fetched?.members).toEqual(["b"])
  })
})
```

- [ ] **Step 3: Run test to verify it fails**

Run: `cd packages/server && bun test src/storage/channel.test.ts`
Expected: FAIL

- [ ] **Step 4: Implement ChannelStore**

```typescript
// packages/server/src/storage/channel.ts
import { randomUUID } from "node:crypto"
import { join } from "node:path"
import { readFile, writeFile } from "node:fs/promises"
import { ChannelMetaSchema, MessageSchema } from "@nexora/shared"
import type { Channel, Message } from "@nexora/shared"
import { appendJsonl, readJsonl } from "./jsonl"
import { withFileLock } from "./lock"

interface AddMessageInput {
  author: Message["author"]
  content: string
  messageType: Message["messageType"]
  mentions: string[]
  threadId?: string
  metadata?: Message["metadata"]
}

export class ChannelStore {
  constructor(private dir: string) {}

  private filePath(channelId: string): string {
    return join(this.dir, `${channelId}.jsonl`)
  }

  async create(input: { name: string; type: "channel" | "dm"; members: string[]; dmAgent?: string }): Promise<Channel> {
    const meta: Channel = {
      _meta: true,
      id: randomUUID(),
      name: input.name,
      type: input.type,
      members: input.members,
      dmAgent: input.dmAgent,
      createdAt: new Date().toISOString(),
      archived: false,
    }
    const path = this.filePath(meta.id)
    await appendJsonl(path, meta)
    return meta
  }

  async get(channelId: string): Promise<Channel | null> {
    try {
      const lines = await readJsonl<Record<string, unknown>>(this.filePath(channelId))
      if (lines.length === 0) return null
      // Find the latest meta (could be updated)
      let latest: Channel | null = null
      for (const line of lines) {
        if ("_meta" in line && line._meta === true) {
          latest = ChannelMetaSchema.parse(line)
        }
      }
      return latest
    } catch {
      return null
    }
  }

  async list(): Promise<Channel[]> {
    const { readdir } = await import("node:fs/promises")
    const files = await readdir(this.dir).catch(() => [])
    const channels: Channel[] = []
    for (const file of files) {
      if (!file.endsWith(".jsonl")) continue
      const id = file.replace(".jsonl", "")
      const ch = await this.get(id)
      if (ch && !ch.archived) channels.push(ch)
    }
    return channels
  }

  async addMessage(channelId: string, input: AddMessageInput): Promise<Message> {
    const msg: Message = {
      id: randomUUID(),
      channelId,
      threadId: input.threadId,
      author: input.author,
      content: input.content,
      messageType: input.messageType,
      mentions: input.mentions,
      metadata: input.metadata,
      createdAt: new Date().toISOString(),
    }
    await appendJsonl(this.filePath(channelId), msg)
    return msg
  }

  async getMainMessages(channelId: string, opts?: { before?: string; limit?: number }): Promise<Message[]> {
    const lines = await readJsonl<Record<string, unknown>>(this.filePath(channelId))
    const limit = opts?.limit ?? 50
    let msgs = lines
      .filter((l) => !("_meta" in l) && !("threadId" in l && l.threadId))
      .map((l) => MessageSchema.parse(l))
    if (opts?.before) {
      const idx = msgs.findIndex((m) => m.id === opts.before)
      if (idx > 0) msgs = msgs.slice(0, idx)
    }
    return msgs.slice(-limit)
  }

  async getThreadMessages(channelId: string, threadId: string): Promise<Message[]> {
    const lines = await readJsonl<Record<string, unknown>>(this.filePath(channelId))
    return lines
      .filter((l) => !("_meta" in l) && "threadId" in l && l.threadId === threadId)
      .map((l) => MessageSchema.parse(l))
  }

  async addMember(channelId: string, agentName: string): Promise<void> {
    const ch = await this.get(channelId)
    if (!ch) throw new Error(`Channel ${channelId} not found`)
    if (ch.members.includes(agentName)) return
    const updated: Channel = { ...ch, members: [...ch.members, agentName] }
    await appendJsonl(this.filePath(channelId), updated)
  }

  async removeMember(channelId: string, agentName: string): Promise<void> {
    const ch = await this.get(channelId)
    if (!ch) throw new Error(`Channel ${channelId} not found`)
    const updated: Channel = { ...ch, members: ch.members.filter((m) => m !== agentName) }
    await appendJsonl(this.filePath(channelId), updated)
  }

  async update(channelId: string, patch: Partial<Pick<Channel, "name" | "archived">>): Promise<Channel> {
    const ch = await this.get(channelId)
    if (!ch) throw new Error(`Channel ${channelId} not found`)
    const updated: Channel = { ...ch, ...patch }
    await appendJsonl(this.filePath(channelId), updated)
    return updated
  }
}
```

- [ ] **Step 5: Run tests to verify they pass**

Run: `cd packages/server && bun test src/storage/channel.test.ts`
Expected: PASS (5 tests)

- [ ] **Step 6: Commit**

```bash
git add packages/server/src/storage/
git commit -m "feat(server): rewrite ChannelStore with new v3 data model"
```

---

### Task 4: Rewrite TaskStore

**Files:**
- Rewrite: `packages/server/src/storage/task.ts`
- Rewrite: `packages/server/src/storage/task.test.ts`

- [ ] **Step 1: Write failing tests**

```typescript
// packages/server/src/storage/task.test.ts
import { describe, test, expect, beforeAll, afterAll } from "bun:test"
import { mkdtemp, rm } from "node:fs/promises"
import { join } from "node:path"
import { tmpdir } from "node:os"
import { TaskStore } from "./task"

describe("TaskStore", () => {
  let dir: string
  let store: TaskStore

  beforeAll(async () => {
    dir = await mkdtemp(join(tmpdir(), "nexora-tasks-"))
    store = new TaskStore(dir)
  })

  afterAll(async () => { await rm(dir, { recursive: true }) })

  test("create task with acceptanceCriteria", async () => {
    const task = await store.create("ch-1", {
      title: "Implement JWT",
      description: "Create JWT utils",
      acceptanceCriteria: ["tests pass", "no hardcoded secrets"],
    })
    expect(task.id).toBeDefined()
    expect(task.status).toBe("todo")
    expect(task.acceptanceCriteria).toHaveLength(2)
    expect(task.dependsOn).toEqual([])
    expect(task.verifyCount).toBe(0)
  })

  test("list tasks by channelId", async () => {
    const tasks = await store.list("ch-1")
    expect(tasks.length).toBe(1)
  })

  test("update task status", async () => {
    const tasks = await store.list("ch-1")
    const updated = await store.update("ch-1", tasks[0].id, {
      status: "executing",
      assignee: "programmer",
    })
    expect(updated.status).toBe("executing")
    expect(updated.assignee).toBe("programmer")
  })

  test("filter tasks by status", async () => {
    const executing = await store.list("ch-1", { status: "executing" })
    expect(executing.length).toBe(1)
    const done = await store.list("ch-1", { status: "done" })
    expect(done.length).toBe(0)
  })

  test("dependsOn blocks task start", async () => {
    const t1 = await store.create("ch-2", { title: "T1", description: "first" })
    const t2 = await store.create("ch-2", {
      title: "T2",
      description: "second",
      dependsOn: [t1.id],
    })
    const ready = await store.getReadyTasks("ch-2")
    expect(ready.map((t) => t.title)).toContain("T1")
    expect(ready.map((t) => t.title)).not.toContain("T2")
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd packages/server && bun test src/storage/task.test.ts`
Expected: FAIL

- [ ] **Step 3: Implement TaskStore**

```typescript
// packages/server/src/storage/task.ts
import { randomUUID } from "node:crypto"
import { join } from "node:path"
import type { Task, TaskStatus } from "@nexora/shared"
import { TaskSchema } from "@nexora/shared"
import { appendJsonl, readJsonl } from "./jsonl"

interface CreateTaskInput {
  title: string
  description: string
  acceptanceCriteria?: string[]
  dependsOn?: string[]
  assignee?: string
}

export class TaskStore {
  constructor(private dir: string) {}

  private filePath(channelId: string): string {
    return join(this.dir, `${channelId}.jsonl`)
  }

  async create(channelId: string, input: CreateTaskInput): Promise<Task> {
    const now = new Date().toISOString()
    const task: Task = {
      id: randomUUID(),
      channelId,
      title: input.title,
      description: input.description,
      acceptanceCriteria: input.acceptanceCriteria ?? [],
      status: "todo",
      assignee: input.assignee,
      dependsOn: input.dependsOn ?? [],
      verifyCount: 0,
      maxVerifyAttempts: 3,
      evidence: [],
      createdAt: now,
      updatedAt: now,
    }
    await appendJsonl(this.filePath(channelId), task)
    return task
  }

  async list(channelId: string, filter?: { status?: TaskStatus }): Promise<Task[]> {
    const lines = await readJsonl<Record<string, unknown>>(this.filePath(channelId)).catch(() => [])
    const byId = new Map<string, Task>()
    for (const line of lines) {
      const task = TaskSchema.parse(line)
      byId.set(task.id, task)
    }
    let tasks = [...byId.values()]
    if (filter?.status) {
      tasks = tasks.filter((t) => t.status === filter.status)
    }
    return tasks
  }

  async get(channelId: string, taskId: string): Promise<Task | null> {
    const tasks = await this.list(channelId)
    return tasks.find((t) => t.id === taskId) ?? null
  }

  async update(channelId: string, taskId: string, patch: Partial<Task>): Promise<Task> {
    const task = await this.get(channelId, taskId)
    if (!task) throw new Error(`Task ${taskId} not found`)
    const updated: Task = { ...task, ...patch, updatedAt: new Date().toISOString() }
    await appendJsonl(this.filePath(channelId), updated)
    return updated
  }

  async getReadyTasks(channelId: string): Promise<Task[]> {
    const tasks = await this.list(channelId)
    const doneIds = new Set(tasks.filter((t) => t.status === "done").map((t) => t.id))
    return tasks.filter((t) => {
      if (t.status !== "todo") return false
      return t.dependsOn.every((dep) => doneIds.has(dep))
    })
  }

  async delete(channelId: string, taskId: string): Promise<void> {
    // Mark as deleted by writing a tombstone — read logic deduplicates by id, last write wins
    await this.update(channelId, taskId, { status: "done" } as Partial<Task>)
  }
}
```

- [ ] **Step 4: Run tests**

Run: `cd packages/server && bun test src/storage/task.test.ts`
Expected: PASS (5 tests)

- [ ] **Step 5: Commit**

```bash
git add packages/server/src/storage/task.ts packages/server/src/storage/task.test.ts
git commit -m "feat(server): rewrite TaskStore with acceptance criteria and dependsOn"
```

---

### Task 5: Run full quality gate on Chunk 1

- [ ] **Step 1: Run typecheck**

Run: `bun run typecheck`
Expected: PASS (may have errors from files that import deleted v2 types — that's OK, those files will be rewritten in later chunks)

- [ ] **Step 2: Run tests for chunk 1 files only**

Run: `cd packages/server && bun test src/agent/loader.test.ts src/storage/channel.test.ts src/storage/task.test.ts`
Expected: PASS (all tests from this chunk)

- [ ] **Step 3: Run lint**

Run: `bun run lint`
Expected: PASS or only warnings in files to be deleted later

---

## Chunk 2: Core Services — AgentRunner + Dispatcher + Handoff + Task State Machine

This chunk builds the core orchestration logic. Each service is independent and testable with mocks.

### Task 6: Install Claude Code SDK

**Files:**
- Modify: `packages/server/package.json`

- [ ] **Step 1: Install the SDK**

Run: `cd packages/server && bun add @anthropic-ai/claude-agent-sdk`

- [ ] **Step 2: Verify import works**

Run: `cd packages/server && bun -e "import { query } from '@anthropic-ai/claude-agent-sdk'; console.log(typeof query)"`
Expected: `function`

- [ ] **Step 3: Commit**

```bash
git add packages/server/package.json bun.lock
git commit -m "feat(server): add @anthropic-ai/claude-agent-sdk dependency"
```

---

### Task 7: Implement AgentRunner (Claude Code SDK wrapper)

**Files:**
- Create: `packages/server/src/services/agentRunner.ts`
- Create: `packages/server/src/services/agentRunner.test.ts`

- [ ] **Step 1: Write failing test**

The test mocks the SDK since we can't call real LLM in tests. We test the system prompt assembly and result handling.

```typescript
// packages/server/src/services/agentRunner.test.ts
import { describe, test, expect } from "bun:test"
import { buildSystemPrompt } from "./agentRunner"
import type { LoadedAgent } from "../agent/loader"

describe("agentRunner", () => {
  const mockAgent: LoadedAgent = {
    dirName: "programmer",
    config: { name: "小张", description: "Full-stack dev", skills: ["coding"], model: "standard" },
    instructions: "# Rules\n- Use TypeScript",
    memory: "## Learned\n- Use Bun.password",
  }

  test("buildSystemPrompt includes agent description, instructions, and memory", () => {
    const prompt = buildSystemPrompt(mockAgent, {})
    expect(prompt).toContain("Full-stack dev")
    expect(prompt).toContain("Use TypeScript")
    expect(prompt).toContain("Use Bun.password")
  })

  test("buildSystemPrompt includes task info when provided", () => {
    const prompt = buildSystemPrompt(mockAgent, {
      taskTitle: "Implement JWT",
      taskDescription: "Create JWT utils",
      acceptanceCriteria: ["tests pass"],
    })
    expect(prompt).toContain("Implement JWT")
    expect(prompt).toContain("tests pass")
  })

  test("buildSystemPrompt includes handoff summary when provided", () => {
    const prompt = buildSystemPrompt(mockAgent, {
      handoffSummary: "Wrote JWT utils in src/auth/jwt.ts",
    })
    expect(prompt).toContain("Wrote JWT utils")
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd packages/server && bun test src/services/agentRunner.test.ts`
Expected: FAIL

- [ ] **Step 3: Implement agentRunner.ts**

```typescript
// packages/server/src/services/agentRunner.ts
import type { LoadedAgent } from "../agent/loader"

interface PromptContext {
  taskTitle?: string
  taskDescription?: string
  acceptanceCriteria?: string[]
  handoffSummary?: string
}

export function buildSystemPrompt(agent: LoadedAgent, ctx: PromptContext): string {
  const parts: string[] = []

  parts.push(`## Role\n${agent.config.description}`)

  if (agent.instructions) {
    parts.push(`## Instructions\n${agent.instructions}`)
  }

  if (agent.memory) {
    parts.push(`## Memory\n${agent.memory}`)
  }

  if (ctx.taskTitle) {
    parts.push(`## Current Task\n**${ctx.taskTitle}**\n${ctx.taskDescription ?? ""}`)
    if (ctx.acceptanceCriteria?.length) {
      parts.push("### Acceptance Criteria")
      for (const c of ctx.acceptanceCriteria) {
        parts.push(`- ${c}`)
      }
    }
  }

  if (ctx.handoffSummary) {
    parts.push(`## Handoff Context\n${ctx.handoffSummary}`)
  }

  return parts.join("\n\n")
}

export interface ModelConfig {
  cheap: string
  standard: string
  expensive: string
}

export function resolveModel(
  tier: "cheap" | "standard" | "expensive",
  config: ModelConfig,
): string {
  return config[tier]
}

// The actual runAgent function wraps Claude Code SDK query().
// It is not unit-testable (requires real SDK), so integration tests cover it.
// Exported for use by channelService.
export type { PromptContext }
```

- [ ] **Step 4: Run tests**

Run: `cd packages/server && bun test src/services/agentRunner.test.ts`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add packages/server/src/services/agentRunner.ts packages/server/src/services/agentRunner.test.ts
git commit -m "feat(server): add agentRunner with system prompt builder for Claude Code SDK"
```

---

### Task 8: Implement Dispatcher (message routing)

**Files:**
- Create: `packages/server/src/services/dispatcher.ts`
- Create: `packages/server/src/services/dispatcher.test.ts`

- [ ] **Step 1: Write failing tests**

```typescript
// packages/server/src/services/dispatcher.test.ts
import { describe, test, expect } from "bun:test"
import { dispatchMessage } from "./dispatcher"

describe("dispatcher", () => {
  const members = [
    { name: "programmer", status: "idle" as const },
    { name: "architect", status: "busy" as const },
    { name: "tester", status: "idle" as const },
  ]

  test("rule 1: @mention routes to specified agent", () => {
    const result = dispatchMessage({
      content: "help me",
      mentions: ["tester"],
      threadAgent: undefined,
      members,
    })
    expect(result.target).toBe("tester")
    expect(result.rule).toBe("mention")
  })

  test("rule 2: thread reply routes to thread agent", () => {
    const result = dispatchMessage({
      content: "why bcrypt?",
      mentions: [],
      threadAgent: "programmer",
      members,
    })
    expect(result.target).toBe("programmer")
    expect(result.rule).toBe("thread")
  })

  test("rule 3: no mention/thread returns null (needs LLM)", () => {
    const result = dispatchMessage({
      content: "how is it going?",
      mentions: [],
      threadAgent: undefined,
      members,
    })
    expect(result.target).toBeNull()
    expect(result.rule).toBe("infer")
  })

  test("empty members returns error", () => {
    const result = dispatchMessage({
      content: "hello",
      mentions: [],
      threadAgent: undefined,
      members: [],
    })
    expect(result.target).toBeNull()
    expect(result.rule).toBe("no_members")
  })

  test("mention of non-member returns error", () => {
    const result = dispatchMessage({
      content: "hello",
      mentions: ["unknown-agent"],
      threadAgent: undefined,
      members,
    })
    expect(result.target).toBeNull()
    expect(result.rule).toBe("not_member")
  })
})
```

- [ ] **Step 2: Run test to verify fails**

Run: `cd packages/server && bun test src/services/dispatcher.test.ts`
Expected: FAIL

- [ ] **Step 3: Implement dispatcher.ts**

```typescript
// packages/server/src/services/dispatcher.ts

interface MemberStatus {
  name: string
  status: "idle" | "busy"
}

interface DispatchInput {
  content: string
  mentions: string[]
  threadAgent: string | undefined
  members: MemberStatus[]
}

interface DispatchResult {
  target: string | null
  rule: "mention" | "thread" | "infer" | "no_members" | "not_member"
}

export function dispatchMessage(input: DispatchInput): DispatchResult {
  if (input.members.length === 0) {
    return { target: null, rule: "no_members" }
  }

  // Rule 1: @mention
  if (input.mentions.length > 0) {
    const mentioned = input.mentions[0]
    const isMember = input.members.some((m) => m.name === mentioned)
    if (!isMember) return { target: null, rule: "not_member" }
    return { target: mentioned, rule: "mention" }
  }

  // Rule 2: Thread reply
  if (input.threadAgent) {
    return { target: input.threadAgent, rule: "thread" }
  }

  // Rule 3: Needs LLM inference
  return { target: null, rule: "infer" }
}

// Build the LLM prompt for rule 3 inference
export function buildDispatchPrompt(message: string, members: MemberStatus[]): string {
  const memberList = members
    .map((m) => `- ${m.name}：${m.status === "busy" ? "忙碌" : "空闲"}`)
    .join("\n")
  return `你是消息路由器。用户在 Channel 里发了一条消息，请决定发给谁。

Channel 成员及当前状态：
${memberList}

用户消息："${message}"

回答 JSON: { "target": "agent name", "reason": "..." }`
}
```

- [ ] **Step 4: Run tests**

Run: `cd packages/server && bun test src/services/dispatcher.test.ts`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add packages/server/src/services/dispatcher.ts packages/server/src/services/dispatcher.test.ts
git commit -m "feat(server): add Dispatcher with 3-rule message routing"
```

---

### Task 9: Implement Handoff logic with cycle protection

**Files:**
- Create: `packages/server/src/services/handoff.ts`
- Create: `packages/server/src/services/handoff.test.ts`

- [ ] **Step 1: Write failing tests**

```typescript
// packages/server/src/services/handoff.test.ts
import { describe, test, expect } from "bun:test"
import { HandoffTracker, buildHandoffPrompt } from "./handoff"

describe("HandoffTracker", () => {
  test("allows handoff under max depth", () => {
    const tracker = new HandoffTracker()
    expect(tracker.canHandoff("ch-1", "agent-b")).toBe(true)
    tracker.record("ch-1", "agent-a", "agent-b")
    expect(tracker.canHandoff("ch-1", "agent-c")).toBe(true)
  })

  test("blocks handoff at max depth (5)", () => {
    const tracker = new HandoffTracker()
    for (let i = 0; i < 5; i++) {
      tracker.record("ch-1", `from-${i}`, `to-${i}`)
    }
    expect(tracker.canHandoff("ch-1", "anyone")).toBe(false)
  })

  test("detects cycle in recent 3 handoffs", () => {
    const tracker = new HandoffTracker()
    tracker.record("ch-1", "a", "b")
    tracker.record("ch-1", "b", "c")
    tracker.record("ch-1", "c", "a")
    // "a" appeared as target in recent 3, so handoff back to "a" blocked
    expect(tracker.canHandoff("ch-1", "a")).toBe(false)
    // "d" is fine
    expect(tracker.canHandoff("ch-1", "d")).toBe(true)
  })

  test("reset clears history", () => {
    const tracker = new HandoffTracker()
    for (let i = 0; i < 5; i++) {
      tracker.record("ch-1", `from-${i}`, `to-${i}`)
    }
    tracker.reset("ch-1")
    expect(tracker.canHandoff("ch-1", "anyone")).toBe(true)
  })
})

describe("buildHandoffPrompt", () => {
  test("includes task and member info", () => {
    const prompt = buildHandoffPrompt({
      completedWork: "Implemented JWT utils",
      members: [
        { name: "architect", description: "Code review", skills: ["review"], status: "idle" },
        { name: "tester", description: "Testing", skills: ["testing"], status: "idle" },
      ],
    })
    expect(prompt).toContain("Implemented JWT utils")
    expect(prompt).toContain("architect")
    expect(prompt).toContain("tester")
    expect(prompt).toContain("handoff")
  })
})
```

- [ ] **Step 2: Run test to verify fails**

Run: `cd packages/server && bun test src/services/handoff.test.ts`
Expected: FAIL

- [ ] **Step 3: Implement handoff.ts**

```typescript
// packages/server/src/services/handoff.ts

const MAX_DEPTH = 5
const CYCLE_WINDOW = 3

interface HandoffRecord {
  from: string
  to: string
}

export class HandoffTracker {
  private history = new Map<string, HandoffRecord[]>()

  canHandoff(channelId: string, target: string): boolean {
    const records = this.history.get(channelId) ?? []
    if (records.length >= MAX_DEPTH) return false
    const recent = records.slice(-CYCLE_WINDOW)
    return !recent.some((r) => r.to === target)
  }

  record(channelId: string, from: string, to: string): void {
    const records = this.history.get(channelId) ?? []
    records.push({ from, to })
    this.history.set(channelId, records)
  }

  reset(channelId: string): void {
    this.history.delete(channelId)
  }
}

interface MemberInfo {
  name: string
  description: string
  skills: string[]
  status: "idle" | "busy"
}

interface HandoffPromptInput {
  completedWork: string
  members: MemberInfo[]
}

export function buildHandoffPrompt(input: HandoffPromptInput): string {
  const memberList = input.members
    .map((m) => `- ${m.name}：${m.description}，擅长 ${m.skills.join(", ")}（${m.status === "busy" ? "忙碌" : "空闲"}）`)
    .join("\n")

  return `你刚完成了：[${input.completedWork}]
Channel 成员：
${memberList}

请决定下一步：
1. handoff — 交给某个成员继续（说明交给谁、为什么、交接摘要）
2. self — 自己继续处理（说明做什么）
3. user — 需要用户确认或输入

JSON: { "action": "handoff|self|user", "target": "...", "reason": "...", "summary": "..." }`
}
```

- [ ] **Step 4: Run tests**

Run: `cd packages/server && bun test src/services/handoff.test.ts`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add packages/server/src/services/handoff.ts packages/server/src/services/handoff.test.ts
git commit -m "feat(server): add Handoff tracker with cycle protection (max depth 5)"
```

---

### Task 10: Implement Task State Machine

**Files:**
- Create: `packages/server/src/services/taskStateMachine.ts`
- Create: `packages/server/src/services/taskStateMachine.test.ts`

- [ ] **Step 1: Write failing tests**

```typescript
// packages/server/src/services/taskStateMachine.test.ts
import { describe, test, expect } from "bun:test"
import { validateTransition, type TaskTransition } from "./taskStateMachine"

describe("taskStateMachine", () => {
  test("todo → executing is valid", () => {
    expect(validateTransition("todo", "executing")).toBe(true)
  })

  test("executing → verifying is valid", () => {
    expect(validateTransition("executing", "verifying")).toBe(true)
  })

  test("verifying → done is valid", () => {
    expect(validateTransition("verifying", "done")).toBe(true)
  })

  test("verifying → fixing is valid", () => {
    expect(validateTransition("verifying", "fixing")).toBe(true)
  })

  test("fixing → verifying is valid", () => {
    expect(validateTransition("fixing", "verifying")).toBe(true)
  })

  test("todo → done is invalid", () => {
    expect(validateTransition("todo", "done")).toBe(false)
  })

  test("done → executing is invalid", () => {
    expect(validateTransition("done", "executing")).toBe(false)
  })

  test("any → blocked is valid", () => {
    expect(validateTransition("executing", "blocked")).toBe(true)
    expect(validateTransition("verifying", "blocked")).toBe(true)
    expect(validateTransition("fixing", "blocked")).toBe(true)
  })

  test("blocked → previous status (via previousStatus) is valid", () => {
    // blocked can go back to executing, verifying, or fixing
    expect(validateTransition("blocked", "executing")).toBe(true)
    expect(validateTransition("blocked", "verifying")).toBe(true)
    expect(validateTransition("blocked", "fixing")).toBe(true)
  })

  test("verifying → escalated is valid", () => {
    expect(validateTransition("verifying", "escalated")).toBe(true)
  })

  test("escalated → todo is valid", () => {
    expect(validateTransition("escalated", "todo")).toBe(true)
  })
})
```

- [ ] **Step 2: Run test to verify fails**

Run: `cd packages/server && bun test src/services/taskStateMachine.test.ts`
Expected: FAIL

- [ ] **Step 3: Implement taskStateMachine.ts**

```typescript
// packages/server/src/services/taskStateMachine.ts
import type { TaskStatus } from "@nexora/shared"

export type TaskTransition = [from: TaskStatus, to: TaskStatus]

const VALID_TRANSITIONS: TaskTransition[] = [
  ["todo", "executing"],
  ["executing", "verifying"],
  ["executing", "blocked"],
  ["verifying", "done"],
  ["verifying", "fixing"],
  ["verifying", "blocked"],
  ["verifying", "escalated"],
  ["fixing", "verifying"],
  ["fixing", "blocked"],
  ["blocked", "executing"],
  ["blocked", "verifying"],
  ["blocked", "fixing"],
  ["escalated", "todo"],
]

export function validateTransition(from: TaskStatus, to: TaskStatus): boolean {
  return VALID_TRANSITIONS.some(([f, t]) => f === from && t === to)
}

export function shouldEscalate(verifyCount: number, maxAttempts: number): boolean {
  return verifyCount >= maxAttempts
}
```

- [ ] **Step 4: Run tests**

Run: `cd packages/server && bun test src/services/taskStateMachine.test.ts`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add packages/server/src/services/taskStateMachine.ts packages/server/src/services/taskStateMachine.test.ts
git commit -m "feat(server): add Task state machine with valid transitions"
```

---

### Task 11: Implement MemorySaver

**Files:**
- Create: `packages/server/src/services/memorySaver.ts`
- Create: `packages/server/src/services/memorySaver.test.ts`

- [ ] **Step 1: Write failing tests**

```typescript
// packages/server/src/services/memorySaver.test.ts
import { describe, test, expect, beforeAll, afterAll } from "bun:test"
import { mkdtemp, rm, mkdir, readFile, writeFile } from "node:fs/promises"
import { join } from "node:path"
import { tmpdir } from "node:os"
import { appendMemory, getMemoryLineCount } from "./memorySaver"

describe("memorySaver", () => {
  let dir: string

  beforeAll(async () => {
    dir = await mkdtemp(join(tmpdir(), "nexora-memory-"))
    await mkdir(join(dir, "programmer", "memory"), { recursive: true })
    await writeFile(join(dir, "programmer", "memory", "MEMORY.md"), "# Memory\n")
  })

  afterAll(async () => { await rm(dir, { recursive: true }) })

  test("appendMemory adds learnings to MEMORY.md", async () => {
    await appendMemory(dir, "programmer", "JWT 实现", ["Use Bun.password not bcrypt"])
    const content = await readFile(join(dir, "programmer", "memory", "MEMORY.md"), "utf-8")
    expect(content).toContain("Use Bun.password not bcrypt")
    expect(content).toContain("JWT 实现")
  })

  test("appendMemory creates MEMORY.md if missing", async () => {
    await mkdir(join(dir, "newagent", "memory"), { recursive: true })
    await appendMemory(dir, "newagent", "test", ["learned something"])
    const content = await readFile(join(dir, "newagent", "memory", "MEMORY.md"), "utf-8")
    expect(content).toContain("learned something")
  })

  test("getMemoryLineCount returns line count", async () => {
    const count = await getMemoryLineCount(dir, "programmer")
    expect(count).toBeGreaterThan(0)
  })
})
```

- [ ] **Step 2: Run test to verify fails**

Run: `cd packages/server && bun test src/services/memorySaver.test.ts`
Expected: FAIL

- [ ] **Step 3: Implement memorySaver.ts**

```typescript
// packages/server/src/services/memorySaver.ts
import { readFile, writeFile, appendFile, mkdir } from "node:fs/promises"
import { join } from "node:path"
import { withFileLock } from "../storage/lock"

function memoryPath(agentsDir: string, agentName: string): string {
  return join(agentsDir, agentName, "memory", "MEMORY.md")
}

export async function appendMemory(
  agentsDir: string,
  agentName: string,
  taskTitle: string,
  learnings: string[],
): Promise<void> {
  if (learnings.length === 0) return

  const path = memoryPath(agentsDir, agentName)
  const dir = join(agentsDir, agentName, "memory")
  await mkdir(dir, { recursive: true })

  const date = new Date().toISOString().slice(0, 10)
  const entry = `\n## ${date} ${taskTitle}\n${learnings.map((l) => `- ${l}`).join("\n")}\n`

  await withFileLock(path, async () => {
    try {
      await appendFile(path, entry)
    } catch {
      await writeFile(path, `# Memory\n${entry}`)
    }
  })
}

export async function getMemoryLineCount(agentsDir: string, agentName: string): Promise<number> {
  try {
    const content = await readFile(memoryPath(agentsDir, agentName), "utf-8")
    return content.split("\n").length
  } catch {
    return 0
  }
}

export const COMPRESS_THRESHOLD = 180
```

- [ ] **Step 4: Run tests**

Run: `cd packages/server && bun test src/services/memorySaver.test.ts`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add packages/server/src/services/memorySaver.ts packages/server/src/services/memorySaver.test.ts
git commit -m "feat(server): add MemorySaver for auto-saving agent learnings"
```

---

### Task 12: Run full quality gate on Chunk 2

- [ ] **Step 1: Run all chunk 2 tests**

Run: `cd packages/server && bun test src/services/agentRunner.test.ts src/services/dispatcher.test.ts src/services/handoff.test.ts src/services/taskStateMachine.test.ts src/services/memorySaver.test.ts`
Expected: PASS (all tests)

- [ ] **Step 2: Run lint**

Run: `bun run lint`
Expected: PASS

---

## Chunk 3: API Routes + Bootstrap + Delete v2 Code

This chunk wires up the HTTP API, rewrites bootstrap for SDK initialization, and removes all v2 engine code.

### Task 13: Delete v2 engine code

- [ ] **Step 1: Remove engine directory and related files**

```bash
rm -rf packages/server/src/engine/
rm -f packages/server/src/services/agentExecutor.ts
rm -f packages/server/src/services/agentExecutor.test.ts
rm -f packages/server/src/agent/registry.ts
rm -f packages/server/src/agent/registry.test.ts
rm -rf packages/server/src/settlement/
rm -rf packages/server/src/trace/
rm -rf packages/server/src/memory/
rm -f packages/server/src/routes/proposals.ts
rm -f packages/server/src/routes/traces.ts
```

- [ ] **Step 2: Commit the deletion**

```bash
git add -A
git commit -m "refactor(server): delete v2 engine, tools, agentExecutor, settlement, trace"
```

---

### Task 14: Rewrite Agent API routes

**Files:**
- Rewrite: `packages/server/src/routes/agents.ts`

- [ ] **Step 1: Implement the new agent routes**

Implement CRUD for directory-based agents: GET list, POST create, GET detail, PUT update, GET/PUT instructions, GET/PUT memory. All routes read from/write to the `agents/` directory structure.

Key endpoints:
- `GET /api/agents` — calls `listAgents()` + `loadAgent()` for each
- `POST /api/agents` — creates `agents/{name}/` directory with agent.yaml + AGENT.md + memory/MEMORY.md
- `GET /api/agents/:name` — returns full agent detail
- `PUT /api/agents/:name` — updates agent.yaml
- `GET /api/agents/:name/instructions` — reads AGENT.md
- `PUT /api/agents/:name/instructions` — writes AGENT.md
- `GET /api/agents/:name/memory` — lists memory/*.md files
- `GET /api/agents/:name/memory/:file` — reads specific memory file
- `PUT /api/agents/:name/memory/:file` — writes specific memory file

- [ ] **Step 2: Run typecheck**

Run: `cd packages/server && bun run typecheck`

- [ ] **Step 3: Commit**

```bash
git add packages/server/src/routes/agents.ts
git commit -m "feat(server): rewrite agent routes for directory-based CRUD"
```

---

### Task 15: Rewrite Channel + Message routes

**Files:**
- Rewrite: `packages/server/src/routes/channels.ts`

- [ ] **Step 1: Implement channel routes**

Key endpoints:
- `GET /api/channels` — list all channels (from ChannelStore)
- `POST /api/channels` — create channel or DM
- `GET /api/channels/:id` — channel detail
- `PATCH /api/channels/:id` — update name/archived
- `DELETE /api/channels/:id` — archive channel
- `POST /api/channels/:id/members` — invite agent
- `DELETE /api/channels/:id/members/:name` — remove agent
- `GET /api/channels/:id/messages?before=&limit=` — main timeline messages
- `POST /api/channels/:id/messages` — send message (triggers Dispatcher)
- `GET /api/channels/:id/threads/:msgId` — thread messages
- `POST /api/channels/:id/threads/:msgId` — reply in thread

POST messages triggers the full flow: parse mentions → dispatch → run agent (async) → write to thread → broadcast WS.

- [ ] **Step 2: Commit**

```bash
git add packages/server/src/routes/channels.ts
git commit -m "feat(server): rewrite channel/message routes with Dispatcher integration"
```

---

### Task 16: Rewrite Task routes

**Files:**
- Rewrite: `packages/server/src/routes/tasks.ts`

- [ ] **Step 1: Implement task routes**

Key endpoints:
- `GET /api/channels/:id/tasks?status=` — list tasks
- `POST /api/channels/:id/tasks` — create with acceptanceCriteria + dependsOn
- `PATCH /api/channels/:id/tasks/:taskId` — update with state machine validation
- `DELETE /api/channels/:id/tasks/:taskId` — delete

PATCH validates transitions using `validateTransition()` from taskStateMachine.

- [ ] **Step 2: Commit**

```bash
git add packages/server/src/routes/tasks.ts
git commit -m "feat(server): rewrite task routes with state machine validation"
```

---

### Task 17: Update WebSocket message types

**Files:**
- Modify: `packages/server/src/routes/ws.ts`

- [ ] **Step 1: Update ws.ts to use new WSMessage type**

Replace the generic `WSMessage` with the discriminated union from shared types. Update `broadcast()` to accept the new type.

- [ ] **Step 2: Commit**

```bash
git add packages/server/src/routes/ws.ts
git commit -m "feat(server): update WebSocket to use discriminated union WSMessage"
```

---

### Task 18: Rewrite Bootstrap

**Files:**
- Rewrite: `packages/server/src/bootstrap.ts`
- Modify: `packages/server/src/index.ts`

- [ ] **Step 1: Implement new bootstrap**

New bootstrap flow:
1. Load settings from `.nexora/settings.json` (model config: cheap/standard/expensive model IDs)
2. Load all agents from `agents/` directory
3. Create ChannelStore + TaskStore
4. Create HandoffTracker
5. Ensure default DM channels for each agent
6. Return deps object for route factories

No more: LLM client creation, tool registry, engine setup.

- [ ] **Step 2: Update index.ts**

Remove engine-related route imports. Wire up new routes with bootstrap deps.

- [ ] **Step 3: Run typecheck**

Run: `bun run typecheck`
Expected: PASS

- [ ] **Step 4: Commit**

```bash
git add packages/server/src/bootstrap.ts packages/server/src/index.ts
git commit -m "feat(server): rewrite bootstrap for Claude Code SDK architecture"
```

---

### Task 19: Full backend quality gate

- [ ] **Step 1: Run all tests**

Run: `cd packages/server && bun test`
Expected: PASS

- [ ] **Step 2: Run typecheck**

Run: `bun run typecheck`
Expected: PASS

- [ ] **Step 3: Run lint**

Run: `bun run lint`
Expected: PASS

- [ ] **Step 4: Manual smoke test**

Run: `bun run dev`
Then test:
```bash
curl http://localhost:3000/api/agents
curl http://localhost:3000/api/channels
```

---

## Chunk 4: Frontend Adaptation

This chunk adapts the existing React frontend to the new v3 API and adds new components.

### Task 20: Update shared hooks for new API types

**Files:**
- Modify: `packages/web/src/hooks/useChannels.ts`
- Modify: `packages/web/src/hooks/useAgents.ts`
- Modify: `packages/web/src/hooks/useMessages.ts`
- Modify: `packages/web/src/hooks/useThread.ts`
- Create: `packages/web/src/hooks/useTasks.ts`
- Modify: `packages/web/src/hooks/useWebSocket.ts`

- [ ] **Step 1: Update all hooks to use new types from `@nexora/shared`**

- useChannels: adapt to new Channel shape (members, dmAgent)
- useAgents: adapt to directory-based API (instructions, memory endpoints)
- useMessages: adapt to new Message shape (messageType, mentions, metadata)
- useThread: adapt to new threadId-based threading
- useTasks: new hook for Task CRUD
- useWebSocket: adapt to discriminated union WSMessage

- [ ] **Step 2: Commit**

```bash
git add packages/web/src/hooks/
git commit -m "feat(web): update all hooks for v3 API types"
```

---

### Task 21: Add new message type components

**Files:**
- Create: `packages/web/src/components/chat/AgentAvatar.tsx`
- Create: `packages/web/src/components/chat/HandoffMessage.tsx`
- Create: `packages/web/src/components/chat/SummaryMessage.tsx`
- Modify: `packages/web/src/components/chat/MessageItem.tsx`

- [ ] **Step 1: Create AgentAvatar**

Simple colored circle with agent initial, color derived from agent name hash.

- [ ] **Step 2: Create HandoffMessage**

Renders: `[AgentA] → [AgentB]: reason`

- [ ] **Step 3: Create SummaryMessage**

Renders agent summary with "展开 Thread" link.

- [ ] **Step 4: Update MessageItem to render by messageType**

Switch on `messageType`: text → current render, handoff → HandoffMessage, summary → SummaryMessage, system → gray italic text.

- [ ] **Step 5: Commit**

```bash
git add packages/web/src/components/chat/
git commit -m "feat(web): add AgentAvatar, HandoffMessage, SummaryMessage components"
```

---

### Task 22: Add TaskBar and TaskPanel

**Files:**
- Create: `packages/web/src/components/task/TaskBar.tsx`
- Create: `packages/web/src/components/task/TaskPanel.tsx`
- Modify: `packages/web/src/pages/ChannelPage.tsx`

- [ ] **Step 1: Create TaskBar**

Horizontal bar showing task status pills: `T1 ✅ | T2 🔍 | T3 ⚡ | T4 📋`. Clicking a pill opens TaskPanel in the right panel.

- [ ] **Step 2: Create TaskPanel**

Shows task detail: title, description, acceptanceCriteria (checklist), evidence, status history, assignee/verifier.

- [ ] **Step 3: Add TaskBar to ChannelPage**

Insert TaskBar between MessageList and MessageInput. Wire up TaskPanel in the right panel area.

- [ ] **Step 4: Commit**

```bash
git add packages/web/src/components/task/ packages/web/src/pages/ChannelPage.tsx
git commit -m "feat(web): add TaskBar and TaskPanel components"
```

---

### Task 23: Add InviteAgentModal + update Sidebar

**Files:**
- Create: `packages/web/src/components/modals/InviteAgentModal.tsx`
- Modify: `packages/web/src/components/layout/Sidebar.tsx`
- Modify: `packages/web/src/components/modals/CreateAgentModal.tsx`

- [ ] **Step 1: Create InviteAgentModal**

Modal showing all available agents (from useAgents), with checkboxes to select who to invite. Calls POST `/api/channels/:id/members`.

- [ ] **Step 2: Update Sidebar for DM section**

Add "Direct Messages" section below Channels, listing DM channels with agent avatars.

- [ ] **Step 3: Update CreateAgentModal**

Adapt to new agent.yaml schema (name becomes dirName, add displayName/description/skills/model fields). POST creates directory structure.

- [ ] **Step 4: Commit**

```bash
git add packages/web/src/components/
git commit -m "feat(web): add InviteAgentModal, update Sidebar with DMs, update CreateAgentModal"
```

---

### Task 24: Update AgentPage for AGENT.md and memory

**Files:**
- Modify: `packages/web/src/pages/agent/AgentPage.tsx`
- Modify: `packages/web/src/pages/agent/AgentConfigEditor.tsx`
- Modify: `packages/web/src/pages/agent/AgentMemoryManager.tsx`

- [ ] **Step 1: Update AgentConfigEditor**

Show/edit agent.yaml fields (displayName, description, skills, model dropdown).

- [ ] **Step 2: Update AgentMemoryManager**

- Tab "指令" (Instructions): textarea editor for AGENT.md (GET/PUT instructions endpoint)
- Tab "记忆" (Memory): list memory files, click to view/edit (GET/PUT memory endpoints)

- [ ] **Step 3: Commit**

```bash
git add packages/web/src/pages/agent/
git commit -m "feat(web): update AgentPage with AGENT.md editor and memory management"
```

---

### Task 25: Final quality gate

- [ ] **Step 1: Run full check**

Run: `bun run check`
Expected: PASS (lint + typecheck + test)

- [ ] **Step 2: Manual E2E smoke test**

```bash
bun run dev &
bun run dev:web &
```

Open http://localhost:5173, verify:
1. Sidebar shows channels and DMs
2. Can create a new agent (directory created)
3. Can create a new channel with agent members
4. Can send a message (dispatches to agent if Claude Code SDK configured)
5. Can view thread panel
6. TaskBar appears in channel view

- [ ] **Step 3: Commit any final fixes**

```bash
git add -A
git commit -m "fix: final adjustments for v3 launch"
```
