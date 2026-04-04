# Phase 1: Cleanup + Channel Management Implementation Plan

> **For agentic workers:** REQUIRED: Use superpowers:subagent-driven-development (if subagents available) or superpowers:executing-plans to implement this plan. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Clean up the legacy ConversationStore, add channel CRUD (update/delete), and build Create Channel + Channel Settings modals in the frontend.

**Architecture:** Remove old conversation system entirely (storage, service, routes). Extend ChannelStore with update/delete methods using file locking. Add Neo-Brutalism modal components for channel creation and settings.

**Tech Stack:** Bun, Hono, React 19, Tailwind v4, Zod, JSONL file storage

**Spec:** `docs/superpowers/specs/2026-04-04-channels-threads-agents-design.md`

---

## Chunk 1: Backend Cleanup + ChannelStore Extensions

### Task 1: Clean up legacy ConversationStore

**Files:**
- Delete: `packages/server/src/storage/conversation.ts`
- Delete: `packages/server/src/storage/conversation.test.ts`
- Delete: `packages/server/src/services/chatService.ts`
- Delete: `packages/server/src/routes/chat.ts`
- Modify: `packages/server/src/storage/paths.ts:8` (remove `getConversationsDir`)
- Modify: `packages/server/src/index.ts:3,50,85-88,139` (remove chat imports/routes)
- Modify: `packages/server/src/lark/bridge.ts` (refactor to use ChannelService instead of ChatService)

- [ ] **Step 1: Remove getConversationsDir from paths.ts**

In `packages/server/src/storage/paths.ts`, delete line 8:
```typescript
// DELETE this line:
export function getConversationsDir() { return join(getDataDir(), "conversations"); }
```

- [ ] **Step 2: Delete conversation.ts, conversation.test.ts, chatService.ts, chat.ts**

```bash
rm packages/server/src/storage/conversation.ts
rm packages/server/src/storage/conversation.test.ts
rm packages/server/src/services/chatService.ts
rm packages/server/src/routes/chat.ts
```

- [ ] **Step 3: Remove chat route imports and mounting from index.ts**

In `packages/server/src/index.ts`:

Remove line 3 import:
```typescript
// DELETE:
import { chatRoutes, createChatRoutes } from "./routes/chat.js";
```

Remove line 50 echo mount:
```typescript
// DELETE:
app.route("/api/chat", chatRoutes);
```

Remove lines 85-88 in `start()` (real chat routes creation):
```typescript
// DELETE:
const realChatRoutes = createChatRoutes({
  agentExecutor: deps.agentExecutor,
  agentRegistry: deps.agentRegistry,
});
```

Remove line 139 real mount:
```typescript
// DELETE:
realApp.route("/api/chat", realChatRoutes);
```

Remove `chat` from `rootInfo.endpoints` (line 31):
```typescript
// DELETE:
chat: "/api/chat/conversations",
```

- [ ] **Step 4: Refactor LarkBridge to use ChannelService instead of ChatService**

In `packages/server/src/lark/bridge.ts`, replace the `ChatService` dependency with `ChannelService`. The bridge should use a dedicated lark DM channel instead of the old conversation model:

Replace import (line 3):
```typescript
// REPLACE:
import type { ChatService } from "../services/chatService.js";
// WITH:
import type { ChannelService } from "../services/channelService.js";
import type { ChannelStore } from "../storage/channel.js";
```

Update `LarkBridgeOptions` (lines 10-15):
```typescript
export interface LarkBridgeOptions {
  listener: LarkListener;
  agentExecutor: AgentExecutor;
  agentRegistry: AgentRegistry;
  channelService: ChannelService;
  channelStore: ChannelStore;
}
```

Replace `chatConversations` map (line 39) with `chatChannels`:
```typescript
private chatChannels = new Map<string, string>();
```

Update `handleMessage` (line 67+) to use `channelService.sendMessage()`:
```typescript
private async handleMessage(msg: LarkMessage): Promise<void> {
  if (!this.options) return;
  const { channelService, channelStore } = this.options;

  try {
    const channelId = await this.getOrCreateChannel(channelStore, msg.chatId);
    const reply = await channelService.sendMessage(channelId, msg.content);
    const replyContent = reply?.content ?? "";
    await this.replyToLark(msg, replyContent);
  } catch (err) {
    console.error(
      "[LarkBridge] 处理消息失败:",
      err instanceof Error ? err.message : err,
    );
  }
}
```

Replace `getOrCreateConversation` with `getOrCreateChannel`:
```typescript
private async getOrCreateChannel(
  channelStore: ChannelStore,
  chatId: string,
): Promise<string> {
  const existing = this.chatChannels.get(chatId);
  if (existing) return existing;

  const channel = await channelStore.create({
    name: `lark:${chatId}`,
    type: "dm",
    members: ["user", "router"],
  });
  this.chatChannels.set(chatId, channel.id);
  return channel.id;
}
```

Update `stop()` to use `chatChannels`:
```typescript
stop(): void {
  this.options?.listener.stop();
  this.options = null;
  this.chatChannels.clear();
}
```

- [ ] **Step 5: Backup conversation data**

```bash
mkdir -p data/_archive
cp -r data/conversations data/_archive/conversations-backup-$(date +%Y%m%d) 2>/dev/null || echo "No conversations to backup"
```

- [ ] **Step 6: Run typecheck to verify clean removal**

Run: `cd packages/server && bunx tsc --noEmit`
Expected: PASS with no errors (no remaining imports of deleted files)

- [ ] **Step 5: Run existing tests**

Run: `cd packages/server && bun test`
Expected: All existing tests pass (conversation tests deleted, no remaining references)

- [ ] **Step 6: Commit**

```bash
git add -A
git commit -m "refactor: remove legacy ConversationStore and chat routes

Channel system fully replaces the old conversation model.
Removes conversation.ts, conversation.test.ts, chatService.ts,
chat.ts routes, getConversationsDir() from paths.ts.
Refactors LarkBridge to use ChannelService."
```

---

### Task 2: Add file locking to ChannelStore.incrementReplyCount

**Files:**
- Modify: `packages/server/src/storage/channel.ts:1-4,82-96`
- Modify: `packages/server/src/storage/channel.test.ts`

- [ ] **Step 1: Write failing test for incrementReplyCount concurrency safety**

Add to `packages/server/src/storage/channel.test.ts`:

```typescript
test("incrementReplyCount updates the reply count", async () => {
  const ch = await store.create({ name: "#test", type: "channel", members: ["user"] });
  await store.appendMessage(ch.id, {
    id: "msg-1",
    channelId: ch.id,
    sender: { type: "user", name: "user" },
    content: "Parent",
    mentions: [],
    role: "user",
    createdAt: new Date().toISOString(),
  });
  await store.incrementReplyCount(ch.id, "msg-1");
  await store.incrementReplyCount(ch.id, "msg-1");

  const msgs = await store.getMainMessages(ch.id);
  expect(msgs[0].replyCount).toBe(2);
});
```

- [ ] **Step 2: Run test to verify it passes (existing logic works)**

Run: `cd packages/server && bun test src/storage/channel.test.ts`
Expected: PASS (test verifies existing behavior)

- [ ] **Step 3: Add withFileLock to incrementReplyCount**

In `packages/server/src/storage/channel.ts`, add import at line 3:
```typescript
import { withFileLock } from "./lock";
```

Replace `incrementReplyCount` method (lines 82-96):
```typescript
async incrementReplyCount(channelId: string, parentId: string): Promise<void> {
  const fp = this.filePath(channelId);
  await withFileLock(fp, async () => {
    const lines = await readJsonl<any>(fp);
    let updated = false;
    const result = lines.map((line: any) => {
      if (!line._meta && line.id === parentId) {
        updated = true;
        return { ...line, replyCount: (line.replyCount ?? 0) + 1 };
      }
      return line;
    });
    if (updated) {
      const content = result.map((l: any) => JSON.stringify(l)).join("\n") + "\n";
      await Bun.write(fp, content);
    }
  });
}
```

- [ ] **Step 4: Run tests**

Run: `cd packages/server && bun test src/storage/channel.test.ts`
Expected: All PASS

- [ ] **Step 5: Commit**

```bash
git add packages/server/src/storage/channel.ts packages/server/src/storage/channel.test.ts
git commit -m "fix: add file locking to ChannelStore.incrementReplyCount

Wraps the read-modify-write cycle in withFileLock to prevent
data loss from concurrent agent replies."
```

---

### Task 3: Add UpdateChannelSchema to shared package

**Files:**
- Modify: `packages/shared/src/schemas.ts:124-129`
- Modify: `packages/shared/src/types.ts:64-72`

- [ ] **Step 1: Add UpdateChannelSchema to schemas.ts**

In `packages/shared/src/schemas.ts`, after `CreateChannelSchema` (after line 129), add:

```typescript
export const UpdateChannelSchema = z.object({
  name: z.string().min(1).optional(),
  description: z.string().optional(),
  members: z.array(z.string()).optional(),
});
```

- [ ] **Step 2: Add archived field to ChannelMeta in types.ts**

In `packages/shared/src/types.ts`, modify `ChannelMeta` interface (line 64-72) to add `archived`:

```typescript
export interface ChannelMeta {
  _meta: true;
  id: string;
  name: string;
  type: ChannelType;
  description?: string;
  members: string[];
  createdAt: string;
  archived?: boolean;
}
```

- [ ] **Step 3: Add archived to ChannelMetaSchema**

In `packages/shared/src/schemas.ts`, add `archived` to `ChannelMetaSchema` (after line 67):

```typescript
export const ChannelMetaSchema = z.object({
  _meta: z.literal(true),
  id: z.string(),
  name: z.string(),
  type: z.enum(["channel", "dm"]),
  description: z.string().optional(),
  members: z.array(z.string()),
  createdAt: z.string(),
  archived: z.boolean().optional(),
});
```

- [ ] **Step 4: Typecheck**

Run: `bun run typecheck`
Expected: All three packages PASS

- [ ] **Step 5: Commit**

```bash
git add packages/shared/src/schemas.ts packages/shared/src/types.ts
git commit -m "feat: add UpdateChannelSchema and archived field to ChannelMeta"
```

---

### Task 4: Add ChannelStore.update() with tests

**Files:**
- Modify: `packages/server/src/storage/channel.ts`
- Modify: `packages/server/src/storage/channel.test.ts`

- [ ] **Step 1: Write failing test for update**

Add to `packages/server/src/storage/channel.test.ts`:

```typescript
test("update modifies channel name and members", async () => {
  const ch = await store.create({
    name: "#old",
    type: "channel",
    members: ["user"],
  });
  const updated = await store.update(ch.id, {
    name: "#new",
    members: ["user", "bot"],
  });
  expect(updated).not.toBeNull();
  expect(updated!.name).toBe("#new");
  expect(updated!.members).toEqual(["user", "bot"]);

  // Verify persisted
  const got = await store.get(ch.id);
  expect(got!.name).toBe("#new");
});

test("update returns null for non-existent channel", async () => {
  const result = await store.update("non-existent", { name: "#x" });
  expect(result).toBeNull();
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd packages/server && bun test src/storage/channel.test.ts`
Expected: FAIL with "store.update is not a function"

- [ ] **Step 3: Implement update method**

In `packages/server/src/storage/channel.ts`, add method before `incrementReplyCount`:

```typescript
async update(
  id: string,
  patch: { name?: string; description?: string; members?: string[] },
): Promise<ChannelMeta | null> {
  const fp = this.filePath(id);
  return withFileLock(fp, async () => {
    const lines = await readJsonl<any>(fp);
    if (lines.length === 0 || !lines[0]._meta) return null;

    const meta = { ...lines[0] };
    if (patch.name !== undefined) meta.name = patch.name;
    if (patch.description !== undefined) meta.description = patch.description;
    if (patch.members !== undefined) meta.members = patch.members;

    lines[0] = meta;
    const content = lines.map((l: any) => JSON.stringify(l)).join("\n") + "\n";
    await Bun.write(fp, content);
    return meta as ChannelMeta;
  });
}
```

- [ ] **Step 4: Run tests**

Run: `cd packages/server && bun test src/storage/channel.test.ts`
Expected: All PASS

- [ ] **Step 5: Commit**

```bash
git add packages/server/src/storage/channel.ts packages/server/src/storage/channel.test.ts
git commit -m "feat: add ChannelStore.update() with file locking"
```

---

### Task 5: Add ChannelStore.delete() with tests

**Files:**
- Modify: `packages/server/src/storage/channel.ts`
- Modify: `packages/server/src/storage/channel.test.ts`

- [ ] **Step 1: Write failing test for delete**

Add to `packages/server/src/storage/channel.test.ts`:

```typescript
test("delete removes a channel", async () => {
  const ch = await store.create({
    name: "#doomed",
    type: "channel",
    members: ["user"],
  });
  const deleted = await store.delete(ch.id);
  expect(deleted).toBe(true);

  const got = await store.get(ch.id);
  expect(got).toBeNull();

  const list = await store.list();
  expect(list).toHaveLength(0);
});

test("delete returns false for non-existent channel", async () => {
  const deleted = await store.delete("non-existent");
  expect(deleted).toBe(false);
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd packages/server && bun test src/storage/channel.test.ts`
Expected: FAIL with "store.delete is not a function"

- [ ] **Step 3: Implement delete method**

Add import at top of `packages/server/src/storage/channel.ts`:
```typescript
import { readdir, mkdir, unlink } from "node:fs/promises";
```

The delete method needs a `tasksDir` parameter to also clean up associated task files. Update constructor and add the method:

```typescript
export class ChannelStore {
  constructor(
    private readonly dir: string,
    private readonly tasksDir?: string,
  ) {}
```

Add method after `update`:

```typescript
async delete(id: string): Promise<boolean> {
  const fp = this.filePath(id);
  try {
    await unlink(fp);
    // Also remove associated tasks file
    if (this.tasksDir) {
      try {
        await unlink(join(this.tasksDir, `${id}.jsonl`));
      } catch {
        // tasks file may not exist
      }
    }
    return true;
  } catch (err: any) {
    if (err.code === "ENOENT") return false;
    throw err;
  }
}
```

- [ ] **Step 4: Add guard to appendMessage for deleted channels**

Modify `appendMessage` in `packages/server/src/storage/channel.ts`:

```typescript
async appendMessage(channelId: string, message: ChannelMessage): Promise<void> {
  const fp = this.filePath(channelId);
  const file = Bun.file(fp);
  if (!(await file.exists())) return; // silently skip deleted channels
  await appendJsonl(fp, message);
}
```

- [ ] **Step 5: Write test for appendMessage guard**

```typescript
test("appendMessage silently skips non-existent channel", async () => {
  // Should not throw
  await store.appendMessage("non-existent-id", {
    id: "msg-1",
    channelId: "non-existent-id",
    sender: { type: "user", name: "user" },
    content: "Ghost message",
    mentions: [],
    role: "user",
    createdAt: new Date().toISOString(),
  });
  // No file created
  const got = await store.get("non-existent-id");
  expect(got).toBeNull();
});
```

- [ ] **Step 6: Run all tests**

Run: `cd packages/server && bun test src/storage/channel.test.ts`
Expected: All PASS

- [ ] **Step 7: Update ChannelStore constructor calls in bootstrap.ts**

In `packages/server/src/bootstrap.ts`, where `ChannelStore` is constructed, pass the tasks directory:
```typescript
const channelStore = new ChannelStore(getChannelsDir(), getTasksDir());
```

- [ ] **Step 8: Commit**

```bash
git add packages/server/src/storage/channel.ts packages/server/src/storage/channel.test.ts packages/server/src/bootstrap.ts
git commit -m "feat: add ChannelStore.delete() and appendMessage guard

delete() removes channel JSONL and associated tasks file.
appendMessage() silently skips deleted channels to prevent
ghost files from fire-and-forget agent replies."
```

---

### Task 6: Add PATCH/DELETE routes to channels.ts

**Files:**
- Modify: `packages/server/src/routes/channels.ts:1-91`

- [ ] **Step 1: Add UpdateChannelSchema import**

In `packages/server/src/routes/channels.ts`, modify line 3:
```typescript
import { CreateChannelSchema, SendMessageSchema, UpdateChannelSchema } from "@nexora/shared";
```

- [ ] **Step 2: Add PATCH route**

Add before the final semicolon of the chained Hono routes (before the closing `;` of `createChannelRoutes`):

```typescript
    // Update channel
    .patch("/:id", zValidator("json", UpdateChannelSchema), async (c) => {
      const id = c.req.param("id");
      const body = c.req.valid("json");
      const updated = await deps.channelStore.update(id, body);
      if (!updated) return c.json({ error: "Channel not found" }, 404);
      return c.json(updated);
    })

    // Delete channel
    .delete("/:id", async (c) => {
      const id = c.req.param("id");
      const deleted = await deps.channelStore.delete(id);
      if (!deleted) return c.json({ error: "Channel not found" }, 404);
      return c.json({ ok: true });
    })
```

- [ ] **Step 3: Typecheck**

Run: `bun run typecheck`
Expected: PASS

- [ ] **Step 4: Commit**

```bash
git add packages/server/src/routes/channels.ts
git commit -m "feat: add PATCH and DELETE routes for channels"
```

---

### Task 7: Full backend integration test

- [ ] **Step 1: Run all server tests**

Run: `cd packages/server && bun test`
Expected: All PASS

- [ ] **Step 2: Run full quality gate**

Run: `bun run check`
Expected: lint + typecheck + test all PASS

- [ ] **Step 3: Commit if any lint fixes needed**

---

## Chunk 2: Frontend — Create Channel Modal

### Task 8: Create the CreateChannelModal component

**Files:**
- Create: `packages/web/src/components/modals/CreateChannelModal.tsx`

- [ ] **Step 1: Create the modals directory and component**

```bash
ls packages/web/src/components/modals/ 2>/dev/null || echo "needs creation"
```

- [ ] **Step 2: Write CreateChannelModal.tsx**

Create `packages/web/src/components/modals/CreateChannelModal.tsx`:

```tsx
import { useState } from "react";
import { apiPost } from "../../hooks/api";
import type { AgentInfo } from "../../hooks/useAgents";

interface CreateChannelModalProps {
  agents: AgentInfo[];
  onClose: () => void;
  onCreated: () => void;
}

export function CreateChannelModal({ agents, onClose, onCreated }: CreateChannelModalProps) {
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [channelType, setChannelType] = useState<"channel" | "dm">("channel");
  const [selectedAgents, setSelectedAgents] = useState<string[]>([]);
  const [loading, setLoading] = useState(false);

  function toggleAgent(agentName: string) {
    if (channelType === "dm") {
      setSelectedAgents([agentName]);
      return;
    }
    setSelectedAgents((prev) =>
      prev.includes(agentName) ? prev.filter((a) => a !== agentName) : [...prev, agentName],
    );
  }

  async function handleSubmit() {
    if (!name.trim()) return;
    setLoading(true);
    try {
      const channelName = channelType === "dm" ? `DM:${selectedAgents[0]}` : name.trim();
      await apiPost("/channels", {
        name: channelName,
        type: channelType,
        description: description.trim() || undefined,
        members: ["user", ...selectedAgents],
      });
      onCreated();
      onClose();
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="fixed inset-0 bg-black/20 backdrop-blur-sm flex items-center justify-center z-50">
      <div className="w-full max-w-lg bg-white thick-border comic-shadow flex flex-col">
        {/* Header */}
        <div className="thick-border-b px-6 py-4 flex justify-between items-center">
          <h2 className="text-xl font-black uppercase tracking-tight">CREATE NEW CHANNEL</h2>
          <button onClick={onClose} className="thick-border p-1 hover:bg-red-100">
            <span className="material-symbols-outlined">close</span>
          </button>
        </div>

        {/* Body */}
        <div className="p-6 space-y-5">
          {/* Type */}
          <div className="flex gap-4">
            <label className="flex items-center gap-2 text-xs font-bold uppercase cursor-pointer">
              <input
                type="radio"
                checked={channelType === "channel"}
                onChange={() => setChannelType("channel")}
                className="border-2 border-black w-4 h-4"
              />
              Channel
            </label>
            <label className="flex items-center gap-2 text-xs font-bold uppercase cursor-pointer">
              <input
                type="radio"
                checked={channelType === "dm"}
                onChange={() => setChannelType("dm")}
                className="border-2 border-black w-4 h-4"
              />
              Direct Message
            </label>
          </div>

          {/* Name */}
          {channelType === "channel" && (
            <div className="flex flex-col gap-1.5">
              <label className="text-xs font-bold uppercase">CHANNEL_NAME</label>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full thick-border p-3 font-bold placeholder:opacity-30 focus:border-4 outline-none"
                placeholder="e.g. #project-nexora"
              />
            </div>
          )}

          {/* Description */}
          {channelType === "channel" && (
            <div className="flex flex-col gap-1.5">
              <label className="text-xs font-bold uppercase">DESCRIPTION</label>
              <textarea
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                className="w-full thick-border p-3 font-medium placeholder:opacity-30 focus:border-4 outline-none resize-none"
                placeholder="Optional description..."
                rows={2}
              />
            </div>
          )}

          {/* Agent Selection */}
          <div className="flex flex-col gap-1.5">
            <label className="text-xs font-bold uppercase">
              {channelType === "dm" ? "SELECT AGENT" : "ADD AGENTS"}
            </label>
            <div className="thick-border p-2 max-h-40 overflow-y-auto space-y-1">
              {agents.map((agent) => (
                <label
                  key={agent.name}
                  className="flex items-center gap-2 px-2 py-1 hover:bg-black/5 cursor-pointer"
                >
                  <input
                    type={channelType === "dm" ? "radio" : "checkbox"}
                    checked={selectedAgents.includes(agent.name)}
                    onChange={() => toggleAgent(agent.name)}
                    className="border-2 border-black w-4 h-4"
                    name="agent-select"
                  />
                  <div
                    className={`w-2 h-2 border border-black ${
                      agent.status === "online"
                        ? "bg-green-400"
                        : agent.status === "busy"
                          ? "bg-yellow-400"
                          : "bg-zinc-400"
                    }`}
                  />
                  <span className="text-sm font-medium">{agent.name}</span>
                </label>
              ))}
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="p-6 pt-0 flex justify-end">
          <button
            onClick={handleSubmit}
            disabled={loading || (channelType === "channel" && !name.trim()) || selectedAgents.length === 0}
            className="thick-border px-8 py-3 font-black uppercase tracking-wider text-sm bg-send-bg comic-shadow active:translate-x-0.5 active:translate-y-0.5 active:shadow-none disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {loading ? "CREATING..." : "CREATE CHANNEL"}
          </button>
        </div>
      </div>
    </div>
  );
}
```

- [ ] **Step 3: Typecheck**

Run: `bun run typecheck`
Expected: PASS

- [ ] **Step 4: Commit**

```bash
git add packages/web/src/components/modals/CreateChannelModal.tsx
git commit -m "feat: add CreateChannelModal component

Neo-Brutalism modal for creating channels and DMs.
Supports channel/dm type toggle, agent multi-select,
and DM single-agent select."
```

---

### Task 9: Wire CreateChannelModal into Sidebar

**Files:**
- Modify: `packages/web/src/components/layout/Sidebar.tsx`

- [ ] **Step 1: Add modal state and import**

In `packages/web/src/components/layout/Sidebar.tsx`, add import at top:
```typescript
import { CreateChannelModal } from "../modals/CreateChannelModal";
```

Add state inside `Sidebar()` function (after existing state declarations around line 15):
```typescript
const [showCreateChannel, setShowCreateChannel] = useState(false);
```

- [ ] **Step 2: Connect onAdd to modal toggle**

Change the Channels `SidebarSection` `onAdd` prop (line 48):
```typescript
onAdd={() => setShowCreateChannel(true)}
```

- [ ] **Step 3: Render modal**

Before the closing `</aside>` (before line 137), add:
```tsx
      {showCreateChannel && (
        <CreateChannelModal
          agents={agents}
          onClose={() => setShowCreateChannel(false)}
          onCreated={() => refreshChannels()}
        />
      )}
```

- [ ] **Step 4: Access refreshChannels from context**

Update the destructuring at line 8:
```typescript
const { channels, agents, refreshChannels } = useApp();
```

- [ ] **Step 5: Typecheck and verify**

Run: `bun run typecheck`
Expected: PASS

- [ ] **Step 6: Commit**

```bash
git add packages/web/src/components/layout/Sidebar.tsx
git commit -m "feat: wire CreateChannelModal into Sidebar

Clicking the + button next to CHANNELS opens the modal.
On creation, refreshes the channel list."
```

---

## Chunk 3: Frontend — Channel Settings Modal

### Task 10: Create the ChannelSettingsModal component

**Files:**
- Create: `packages/web/src/components/modals/ChannelSettingsModal.tsx`

- [ ] **Step 1: Write ChannelSettingsModal.tsx**

Create `packages/web/src/components/modals/ChannelSettingsModal.tsx`:

```tsx
import { useState } from "react";
import { apiPatch, apiDelete } from "../../hooks/api";
import type { AgentInfo } from "../../hooks/useAgents";
import type { ChannelMeta } from "../../hooks/useChannels";

interface ChannelSettingsModalProps {
  channel: ChannelMeta;
  agents: AgentInfo[];
  onClose: () => void;
  onUpdated: () => void;
  onDeleted: () => void;
}

export function ChannelSettingsModal({
  channel,
  agents,
  onClose,
  onUpdated,
  onDeleted,
}: ChannelSettingsModalProps) {
  const [name, setName] = useState(channel.name);
  const [description, setDescription] = useState(channel.description ?? "");
  const [members, setMembers] = useState<string[]>(channel.members.filter((m) => m !== "user"));
  const [loading, setLoading] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  function toggleMember(agentName: string) {
    setMembers((prev) =>
      prev.includes(agentName) ? prev.filter((m) => m !== agentName) : [...prev, agentName],
    );
  }

  async function handleSave() {
    setLoading(true);
    try {
      await apiPatch(`/channels/${channel.id}`, {
        name: name.trim(),
        description: description.trim() || undefined,
        members: ["user", ...members],
      });
      onUpdated();
      onClose();
    } finally {
      setLoading(false);
    }
  }

  async function handleDelete() {
    setLoading(true);
    try {
      await apiDelete(`/channels/${channel.id}`);
      onDeleted();
      onClose();
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="fixed inset-0 bg-black/20 backdrop-blur-sm flex items-center justify-center z-50">
      <div className="w-full max-w-lg bg-white thick-border comic-shadow flex flex-col">
        {/* Header */}
        <div className="thick-border-b px-6 py-4 flex justify-between items-center">
          <h2 className="text-xl font-black uppercase tracking-tight">CHANNEL SETTINGS</h2>
          <button onClick={onClose} className="thick-border p-1 hover:bg-red-100">
            <span className="material-symbols-outlined">close</span>
          </button>
        </div>

        {/* Body */}
        <div className="p-6 space-y-5">
          {/* Name */}
          <div className="flex flex-col gap-1.5">
            <label className="text-xs font-bold uppercase">CHANNEL_NAME</label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full thick-border p-3 font-bold placeholder:opacity-30 focus:border-4 outline-none"
            />
          </div>

          {/* Description */}
          <div className="flex flex-col gap-1.5">
            <label className="text-xs font-bold uppercase">DESCRIPTION</label>
            <textarea
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="w-full thick-border p-3 font-medium placeholder:opacity-30 focus:border-4 outline-none resize-none"
              rows={2}
            />
          </div>

          {/* Members */}
          <div className="flex flex-col gap-1.5">
            <label className="text-xs font-bold uppercase">AGENT MEMBERS</label>
            <div className="thick-border p-2 max-h-40 overflow-y-auto space-y-1">
              {agents.map((agent) => (
                <label
                  key={agent.name}
                  className="flex items-center gap-2 px-2 py-1 hover:bg-black/5 cursor-pointer"
                >
                  <input
                    type="checkbox"
                    checked={members.includes(agent.name)}
                    onChange={() => toggleMember(agent.name)}
                    className="border-2 border-black w-4 h-4"
                  />
                  <span className="text-sm font-medium">{agent.name}</span>
                </label>
              ))}
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="p-6 pt-0 flex justify-between">
          {!confirmDelete ? (
            <button
              onClick={() => setConfirmDelete(true)}
              className="thick-border px-4 py-2 font-bold uppercase text-xs text-red-600 hover:bg-red-50"
            >
              DELETE CHANNEL
            </button>
          ) : (
            <div className="flex gap-2">
              <button
                onClick={handleDelete}
                disabled={loading}
                className="thick-border px-4 py-2 font-bold uppercase text-xs bg-red-500 text-white"
              >
                CONFIRM DELETE
              </button>
              <button
                onClick={() => setConfirmDelete(false)}
                className="thick-border px-4 py-2 font-bold uppercase text-xs"
              >
                CANCEL
              </button>
            </div>
          )}
          <button
            onClick={handleSave}
            disabled={loading || !name.trim()}
            className="thick-border px-8 py-3 font-black uppercase tracking-wider text-sm bg-send-bg comic-shadow active:translate-x-0.5 active:translate-y-0.5 active:shadow-none disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {loading ? "SAVING..." : "SAVE CHANGES"}
          </button>
        </div>
      </div>
    </div>
  );
}
```

- [ ] **Step 2: Typecheck**

Run: `bun run typecheck`
Expected: PASS

- [ ] **Step 3: Commit**

```bash
git add packages/web/src/components/modals/ChannelSettingsModal.tsx
git commit -m "feat: add ChannelSettingsModal component

Allows editing channel name, description, and agent members.
Includes two-step delete confirmation."
```

---

### Task 11: Wire ChannelSettingsModal into ChatHeader

**Files:**
- Modify: `packages/web/src/components/chat/ChatHeader.tsx`
- Modify: `packages/web/src/pages/ChannelPage.tsx`

- [ ] **Step 1: Add onSettings callback to ChatHeader**

In `packages/web/src/components/chat/ChatHeader.tsx`, add to props:

```tsx
interface ChatHeaderProps {
  channelName: string;
  memberCount: number;
  onSettings?: () => void;
}

export function ChatHeader({ channelName, memberCount, onSettings }: ChatHeaderProps) {
```

Wire the settings button (line 19):
```tsx
<button
  onClick={onSettings}
  className="p-1.5 thick-border bg-white hover:bg-surface-container-high"
>
  <span className="material-symbols-outlined">settings</span>
</button>
```

- [ ] **Step 2: Add settings state and modal rendering in ChannelPage**

In `packages/web/src/pages/ChannelPage.tsx`, add import:
```typescript
import { ChannelSettingsModal } from "../components/modals/ChannelSettingsModal";
```

Add state:
```typescript
const [showSettings, setShowSettings] = useState(false);
```

Pass `onSettings` to `ChatHeader`:
```tsx
<ChatHeader
  channelName={activeChannel.name}
  memberCount={activeChannel.members.length}
  onSettings={() => setShowSettings(true)}
/>
```

Add modal rendering (before closing div of the page):
```tsx
{showSettings && activeChannel && (
  <ChannelSettingsModal
    channel={activeChannel}
    agents={agents}
    onClose={() => setShowSettings(false)}
    onUpdated={() => refreshChannels()}
    onDeleted={() => {
      refreshChannels();
      navigate("/");
    }}
  />
)}
```

Add `useNavigate` import and `const navigate = useNavigate();` if not already present.

Access `agents` and `refreshChannels` from context:
```typescript
const { channels, agents, onWS, refreshChannels } = useApp();
```

- [ ] **Step 3: Typecheck**

Run: `bun run typecheck`
Expected: PASS

- [ ] **Step 4: Commit**

```bash
git add packages/web/src/components/chat/ChatHeader.tsx packages/web/src/pages/ChannelPage.tsx
git commit -m "feat: wire ChannelSettingsModal to ChatHeader settings button

Clicking the gear icon opens channel settings. On delete,
navigates back to the home route."
```

---

### Task 12: Add @mention autocomplete to MessageInput

**Files:**
- Modify: `packages/web/src/components/chat/MessageInput.tsx`

This implements Spec 1.3: MessageInput @autocomplete candidates = current channel members (excluding "user").

- [ ] **Step 1: Add members prop and autocomplete state**

In `packages/web/src/components/chat/MessageInput.tsx`, update the interface and component:

```tsx
import { useState, useRef } from "react";

interface MessageInputProps {
  channelName: string;
  members?: string[]; // agent names in this channel (excluding "user")
  onSend: (content: string, asTask: boolean) => void;
}

export function MessageInput({ channelName, members = [], onSend }: MessageInputProps) {
  const [content, setContent] = useState("");
  const [asTask, setAsTask] = useState(false);
  const [showMentions, setShowMentions] = useState(false);
  const [mentionFilter, setMentionFilter] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);
```

- [ ] **Step 2: Add mention detection logic**

Add after state declarations:

```tsx
  const filteredMembers = members.filter((m) =>
    m.toLowerCase().includes(mentionFilter.toLowerCase()),
  );

  function handleChange(e: React.ChangeEvent<HTMLInputElement>) {
    const val = e.target.value;
    setContent(val);

    // Check if user is typing @mention
    const lastAt = val.lastIndexOf("@");
    if (lastAt >= 0 && (lastAt === 0 || val[lastAt - 1] === " ")) {
      const partial = val.slice(lastAt + 1);
      if (!partial.includes(" ")) {
        setMentionFilter(partial);
        setShowMentions(true);
        return;
      }
    }
    setShowMentions(false);
  }

  function insertMention(name: string) {
    const lastAt = content.lastIndexOf("@");
    const before = content.slice(0, lastAt);
    setContent(`${before}@${name} `);
    setShowMentions(false);
    inputRef.current?.focus();
  }
```

- [ ] **Step 3: Add mention dropdown to the JSX**

Add the dropdown above the input field, inside the `thick-border` container:

```tsx
<div className="thick-border p-0 flex flex-col h-28 relative">
  {showMentions && filteredMembers.length > 0 && (
    <div className="absolute bottom-full left-0 w-64 thick-border bg-white z-10 max-h-32 overflow-y-auto">
      {filteredMembers.map((name) => (
        <button
          key={name}
          onClick={() => insertMention(name)}
          className="w-full text-left px-3 py-1.5 text-sm font-medium hover:bg-black/5"
        >
          @{name}
        </button>
      ))}
    </div>
  )}
  <input
    ref={inputRef}
    type="text"
    value={content}
    onChange={handleChange}
    onKeyDown={handleKeyDown}
    ...
```

- [ ] **Step 4: Pass members prop from ChannelPage**

In `packages/web/src/pages/ChannelPage.tsx`, where MessageInput is rendered, pass members:

```tsx
<MessageInput
  channelName={activeChannel.name}
  members={activeChannel.members.filter((m) => m !== "user")}
  onSend={handleSend}
/>
```

- [ ] **Step 5: Typecheck**

Run: `bun run typecheck`
Expected: PASS

- [ ] **Step 6: Commit**

```bash
git add packages/web/src/components/chat/MessageInput.tsx packages/web/src/pages/ChannelPage.tsx
git commit -m "feat: add @mention autocomplete to MessageInput

Typing @ shows a dropdown of channel members. Selecting
inserts the @mention into the message. Candidates filtered
by what's typed after @."
```

---

### Task 13: Final quality gate

- [ ] **Step 1: Run full quality check**

Run: `bun run check`
Expected: lint + typecheck + test all PASS

- [ ] **Step 2: Manual smoke test**

Run: `bun run dev` and `bun run dev:web`
Verify in browser:
- Sidebar + button opens Create Channel modal
- Can create a new channel (appears in sidebar after creation)
- Settings gear in ChatHeader opens Channel Settings modal
- Can edit channel name/members and save
- Can delete a channel

- [ ] **Step 3: Commit any final fixes**
