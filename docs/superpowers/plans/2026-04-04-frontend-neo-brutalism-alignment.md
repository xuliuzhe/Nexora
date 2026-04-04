# Frontend Neo-Brutalism Alignment Implementation Plan

> **For agentic workers:** REQUIRED: Use superpowers:subagent-driven-development (if subagents available) or superpowers:executing-plans to implement this plan. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Align all frontend pages with the Editorial Neo-Brutalism design system defined in `design/DESIGN.md`.

**Architecture:** Pure CSS/Tailwind class changes across ~28 files. Phase 1 (globals.css) must run first as it provides shared variables and utility classes. Phases 2-7 are independent and can run in parallel after Phase 1.

**Tech Stack:** Tailwind CSS v4 (`@theme` CSS variables), React 19, Material Symbols Outlined

**Spec:** `docs/superpowers/specs/2026-04-04-frontend-neo-brutalism-alignment-design.md`

---

## Chunk 1: Global Infrastructure + Sidebar + Channel

### Task 1: Global Style Infrastructure

**Files:**
- Modify: `packages/web/src/styles/globals.css`

- [ ] **Step 1: Add missing CSS variables to `@theme`**

In `packages/web/src/styles/globals.css`, add these two lines inside the `@theme { }` block after line 20 (`--color-tertiary-container`):

```css
  --color-primary-fixed: #ffeb3b;
  --color-surface-lowest: #ffffff;
```

- [ ] **Step 2: Add Neo-Brutalism utility classes**

After the existing `.neo-shadow:active` block (line 62), add:

```css
/* Neo-Brutalist input */
.neo-input {
  border: 2px solid #000;
  border-radius: 0;
  background: white;
  padding: 8px 12px;
  font-size: 13px;
  font-weight: 500;
  outline: none;
}
.neo-input:focus {
  background: var(--color-surface-lowest);
  box-shadow: 4px 4px 0 0 var(--color-primary-fixed);
}

/* Neo-Brutalist buttons */
.neo-btn-primary {
  background: var(--color-primary-container);
  border: 2px solid #000;
  padding: 8px 16px;
  font-family: 'Inter', sans-serif;
  font-weight: 700;
  font-size: 12px;
  text-transform: uppercase;
  letter-spacing: 0.05em;
  box-shadow: 2px 2px 0 0 rgba(0,0,0,1);
  transition: transform 0.1s, box-shadow 0.1s;
  cursor: pointer;
}
.neo-btn-primary:hover {
  transform: translate(-2px, -2px);
  box-shadow: 4px 4px 0 0 rgba(0,0,0,1);
}
.neo-btn-primary:active {
  transform: translate(2px, 2px);
  box-shadow: none;
}

.neo-btn-secondary {
  background: white;
  border: 2px solid #000;
  padding: 8px 16px;
  font-family: 'Inter', sans-serif;
  font-weight: 700;
  font-size: 12px;
  text-transform: uppercase;
  letter-spacing: 0.05em;
  box-shadow: 2px 2px 0 0 rgba(0,0,0,1);
  transition: transform 0.1s, box-shadow 0.1s;
  cursor: pointer;
}
.neo-btn-secondary:hover {
  transform: translate(-2px, -2px);
  box-shadow: 4px 4px 0 0 rgba(0,0,0,1);
}
.neo-btn-secondary:active {
  transform: translate(2px, 2px);
  box-shadow: none;
}
```

- [ ] **Step 3: Verify build**

Run: `cd packages/web && bunx --bun vite build 2>&1 | head -5`
Expected: Build succeeds without errors.

- [ ] **Step 4: Commit**

```bash
git add packages/web/src/styles/globals.css
git commit -m "style: add Neo-Brutalism CSS variables and utility classes"
```

---

### Task 2: Sidebar Components

**Files:**
- Modify: `packages/web/src/components/layout/SidebarHeader.tsx`
- Modify: `packages/web/src/components/layout/SidebarChannels.tsx`
- Modify: `packages/web/src/components/layout/SidebarAgents.tsx`
- Modify: `packages/web/src/components/layout/SidebarUserFooter.tsx`
- Modify: `packages/web/src/components/layout/Sidebar.tsx`

- [ ] **Step 1: Fix SidebarHeader.tsx**

Replace `font-[Space_Grotesk]` with `font-headline` (2 occurrences):

Line 4: `font-[Space_Grotesk]` → `font-headline`
Line 7: `font-[Space_Grotesk]` → `font-headline`

Full file after changes:
```tsx
export function SidebarHeader() {
  return (
    <div className="p-6 pb-2">
      <h1 className="text-2xl font-black text-black tracking-tighter font-headline uppercase">
        Nexora
      </h1>
      <p className="font-headline uppercase tracking-wider text-[10px] font-bold text-black/60">
        AI Workspace
      </p>
    </div>
  );
}
```

- [ ] **Step 2: Fix SidebarChannels.tsx — active state per DESIGN.md**

Active state uses `bg-primary-fixed` (yellow) per DESIGN.md (not white).

Line 17: Change active class from:
`"flex items-center gap-3 px-3 py-1.5 bg-white border-2 border-black font-black text-black translate-x-1 translate-y-1 text-sm"`
to:
`"flex items-center gap-3 px-3 py-1.5 bg-primary-fixed border-2 border-black font-black text-black text-sm neo-shadow"`

Note: `bg-primary-fixed` uses the new `--color-primary-fixed` variable from Task 1.

- [ ] **Step 3: Fix SidebarAgents.tsx — active state + border width**

Line 23: Change active class from:
`"bg-white border-2 border-black font-black text-black translate-x-1 translate-y-1"`
to:
`"bg-primary-fixed border-2 border-black font-black text-black neo-shadow"`

Line 28: Change `border border-black` to `border-2 border-black` for thicker status dot borders.

- [ ] **Step 4: Fix SidebarUserFooter.tsx — font + bg**

Line 5: `bg-primary-container/80` → `bg-primary-container`
Line 11: `font-[Space_Grotesk]` → `font-headline`

Full file after changes:
```tsx
import { NavLink } from "react-router";

export function SidebarUserFooter() {
  return (
    <div className="mt-auto p-2 border-t-2 border-black space-y-1 bg-primary-container">
      <NavLink
        to="/settings"
        className="flex items-center gap-3 px-3 py-2 text-black/70 hover:bg-white/50 cursor-pointer"
      >
        <span className="material-symbols-outlined">settings</span>
        <span className="font-headline uppercase tracking-wider text-xs font-bold">Settings</span>
      </NavLink>
    </div>
  );
}
```

- [ ] **Step 5: Verify typecheck + lint**

Run: `bun run typecheck && bun run lint`
Expected: All pass.

- [ ] **Step 6: Commit**

```bash
git add packages/web/src/components/layout/SidebarHeader.tsx packages/web/src/components/layout/SidebarChannels.tsx packages/web/src/components/layout/SidebarAgents.tsx packages/web/src/components/layout/SidebarUserFooter.tsx
git commit -m "style: align Sidebar components with Neo-Brutalism design"
```

---

### Task 3: Channel Page + MessageInput

**Files:**
- Modify: `packages/web/src/pages/channel/ChannelTopBar.tsx`
- Modify: `packages/web/src/pages/channel/ChannelTabs.tsx`
- Modify: `packages/web/src/pages/channel/ChannelView.tsx`
- Modify: `packages/web/src/components/input/MessageInput.tsx`

- [ ] **Step 1: Fix ChannelTopBar.tsx**

Line 12: `bg-[#fffbff]` → `bg-surface`
Line 13: `font-[Space_Grotesk]` → `font-headline`
Line 17: `hover:bg-zinc-100` → `hover:bg-surface-high`

- [ ] **Step 2: Fix ChannelTabs.tsx**

Line 10: `bg-[#fffbff]` → `bg-surface`
Line 17: `text-zinc-400 hover:text-black` → `text-on-surface/60 hover:text-black`
Line 27: `text-zinc-400 hover:text-black` → `text-on-surface/60 hover:text-black`

- [ ] **Step 3: Fix ChannelView.tsx — replace text-text-muted**

Line 52: `text-text-muted` → `text-black/40`
Line 67: `text-text-muted` → `text-black/40`

- [ ] **Step 4: Fix MessageInput.tsx — focus ring → hard shadow**

Line 39: Replace `focus-within:ring-4 ring-primary-container/30` with `focus-within:shadow-[4px_4px_0_0_var(--color-primary-fixed)]`

Line 40: `hover:bg-zinc-100` → `hover:bg-surface-high`
Line 51: `placeholder:text-zinc-400` → `placeholder:text-black/40`
Line 54: `hover:bg-zinc-100` → `hover:bg-surface-high`
Line 68: `text-zinc-400` → `text-black/40`

- [ ] **Step 5: Verify typecheck + lint**

Run: `bun run typecheck && bun run lint`
Expected: All pass.

- [ ] **Step 6: Commit**

```bash
git add packages/web/src/pages/channel/ packages/web/src/components/input/MessageInput.tsx
git commit -m "style: align Channel page and MessageInput with Neo-Brutalism design"
```

---

## Chunk 2: Agent + Task + Settings + Thread/Message

### Task 4: Agent Page

**Files:**
- Modify: `packages/web/src/pages/agent/AgentTopBar.tsx`
- Modify: `packages/web/src/pages/agent/AgentTabs.tsx`
- Modify: `packages/web/src/pages/agent/AgentView.tsx`
- Modify: `packages/web/src/pages/agent/AgentChat.tsx`
- Modify: `packages/web/src/pages/agent/AgentWorkspace.tsx`
- Modify: `packages/web/src/pages/agent/AgentProfile.tsx`
- Modify: `packages/web/src/pages/agent/AgentSkills.tsx`

- [ ] **Step 1: Fix AgentTopBar.tsx**

Line 7: `bg-[#fffbff]` → `bg-surface`
Line 9: `font-[Space_Grotesk]` → `font-headline`
Line 12: `border border-black` → `border-2 border-black`

- [ ] **Step 2: Fix AgentTabs.tsx — replace all invalid classes**

Replace entire className logic. Line 17-31:

```tsx
export function AgentTabs({ agentName, activeTab }: AgentTabsProps) {
  return (
    <div className="px-5 border-b-2 border-black flex gap-0">
      {tabs.map((tab) => {
        const to = tab.key === "chat"
          ? `/agents/${agentName}`
          : `/agents/${agentName}/${tab.key}`;
        return (
          <NavLink
            key={tab.key}
            to={to}
            end={tab.key === "chat"}
            className={`px-3 py-2 text-sm font-medium border-b-2 transition-colors ${
              activeTab === tab.key
                ? "border-primary-container text-on-surface"
                : "border-transparent text-black/40 hover:text-on-surface"
            }`}
          >
            {tab.label}
          </NavLink>
        );
      })}
    </div>
  );
}
```

Key changes:
- `border-border` → `border-black` (and `border-b` → `border-b-2`)
- `border-sidebar` → `border-primary-container`
- `text-text-primary` → `text-on-surface`
- `text-text-muted` → `text-black/40`
- `hover:text-text-primary` → `hover:text-on-surface`

- [ ] **Step 3: Fix AgentView.tsx**

Line 29: `text-text-muted` → `text-black/40`

- [ ] **Step 4: Fix AgentChat.tsx**

Line 15: `text-text-muted` → `text-black/40`
Line 25: `text-text-muted` → `text-black/40`

- [ ] **Step 5: Fix AgentWorkspace.tsx**

Line 35: `border-r border-border` → `border-r-2 border-black`
Line 36: `text-text-muted` → `text-black/40`
Line 38: `text-text-muted` → `text-black/40`
Line 45: Remove `rounded`, change selectedFile styling:
  - `rounded` → remove
  - `bg-sidebar/20` → `bg-primary-container/20`
Line 48: `hover:bg-gray-100` → `hover:bg-surface-high`
Line 61: `text-text-muted` → `text-black/40`
Line 66: `text-text-muted` → `text-black/40`

- [ ] **Step 6: Fix AgentProfile.tsx**

Lines 13, 17, 21, 27, 34: All `text-text-muted` → `text-black/40`
Line 23: `rounded bg-gray-100` → `bg-surface-high border-2 border-black`
Line 37: `rounded bg-gray-100 font-mono` → `bg-surface-high border-2 border-black font-mono`

- [ ] **Step 7: Fix AgentSkills.tsx**

Line 12: `text-text-muted` → `text-black/40`
Line 16: `rounded border border-border` → `border-2 border-black`

- [ ] **Step 8: Verify typecheck + lint**

Run: `bun run typecheck && bun run lint`
Expected: All pass.

- [ ] **Step 9: Commit**

```bash
git add packages/web/src/pages/agent/
git commit -m "style: align Agent page components with Neo-Brutalism design"
```

---

### Task 5: Task Components

**Files:**
- Modify: `packages/web/src/components/task/TaskBoard.tsx`
- Modify: `packages/web/src/components/task/TaskCard.tsx`
- Modify: `packages/web/src/components/task/TaskFilters.tsx`
- Modify: `packages/web/src/components/task/TaskStatusBadge.tsx`

- [ ] **Step 1: Fix TaskBoard.tsx — replace all invalid classes**

Line 32: Replace entire input className:
```
"flex-1 px-3 py-2 rounded border border-border text-sm outline-none focus:border-sidebar focus:ring-1 focus:ring-sidebar/30"
```
→
```
"flex-1 neo-input text-sm"
```

Line 37: Replace entire button className:
```
"px-4 py-2 rounded bg-sidebar text-sidebar-text text-sm font-medium hover:bg-sidebar-hover disabled:opacity-40 transition-colors"
```
→
```
"neo-btn-primary text-sm disabled:opacity-40"
```

Line 44: `text-text-muted` → `text-black/40`
Line 46: `text-text-muted` → `text-black/40`

- [ ] **Step 2: Fix TaskCard.tsx**

Line 17: `bg-zinc-200` → `bg-surface-highest` (todo status)
Line 20: `bg-emerald-200` → `bg-tertiary-container` (done status)

Line 34: `text-zinc-400` → `text-black/40` (done text strikethrough)
Line 38: `text-zinc-400` → `text-black/40` (assignee)
Line 43: `border border-black hover:bg-red-100` → `border-2 border-black hover:bg-secondary-container`

- [ ] **Step 3: Fix TaskFilters.tsx**

Line 26: `text-zinc-500 hover:bg-zinc-100` → `text-black/40 hover:bg-surface-high`

- [ ] **Step 4: Fix TaskStatusBadge.tsx**

Line 6: `bg-zinc-200` → `bg-surface-highest` (todo)
Line 9: `bg-emerald-200` → `bg-tertiary-container` (done)
Line 15: `border border-black` → `border-2 border-black`

- [ ] **Step 5: Verify typecheck + lint**

Run: `bun run typecheck && bun run lint`
Expected: All pass.

- [ ] **Step 6: Commit**

```bash
git add packages/web/src/components/task/
git commit -m "style: align Task components with Neo-Brutalism design"
```

---

### Task 6: Settings Page (Full Restyle)

**Files:**
- Modify: `packages/web/src/pages/settings/SettingsPage.tsx`

- [ ] **Step 1: Rewrite SettingsPage with Tailwind classes**

Replace the entire file content. Remove all inline `style={{}}` and `React.CSSProperties` objects. Use Tailwind classes and design system tokens.

```tsx
import { useState, useEffect } from "react";

interface LLMInfo {
  provider: string;
  model: string;
  baseUrl?: string;
}

interface SettingsData {
  version: string;
  mode: string;
  cheap?: LLMInfo;
  expensive?: LLMInfo;
}

interface ToolInfo {
  name: string;
  description: string;
  isReadOnly: boolean;
  dangerLevel: string;
}

interface AgentInfoRow {
  name: string;
  description: string;
  model: string;
  tools: string[];
}

export function SettingsPage() {
  const [settings, setSettings] = useState<SettingsData | null>(null);
  const [tools, setTools] = useState<ToolInfo[]>([]);
  const [agents, setAgents] = useState<AgentInfoRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    async function fetchAll() {
      setLoading(true);
      setError(null);
      try {
        const [settingsRes, toolsRes, agentsRes] = await Promise.all([
          fetch("/api/settings"),
          fetch("/api/tools"),
          fetch("/api/agents"),
        ]);
        if (settingsRes.ok) setSettings(await settingsRes.json());
        if (toolsRes.ok) setTools(await toolsRes.json());
        if (agentsRes.ok) setAgents(await agentsRes.json());
      } catch (err) {
        setError(err instanceof Error ? err.message : String(err));
      } finally {
        setLoading(false);
      }
    }
    fetchAll();
  }, []);

  if (loading) {
    return <div className="p-8 text-black/40 text-sm font-bold">Loading settings...</div>;
  }

  if (error) {
    return <div className="p-8 text-error text-sm font-bold">Failed to load settings: {error}</div>;
  }

  return (
    <div className="flex-1 overflow-y-auto p-8 max-w-[900px]">
      <h1 className="font-headline font-black text-xl uppercase tracking-tight mb-6">Settings</h1>

      {settings && (
        <Section title="System">
          <InfoRow label="Version" value={settings.version} />
          <InfoRow label="Mode" value={settings.mode} />
        </Section>
      )}

      <Section title="LLM Configuration">
        {settings?.cheap ? (
          <div className="mb-4">
            <div className="text-xs font-black uppercase text-primary mb-1">Cheap (Router)</div>
            <InfoRow label="Provider" value={settings.cheap.provider} />
            <InfoRow label="Model" value={settings.cheap.model} />
            {settings.cheap.baseUrl && <InfoRow label="Base URL" value={settings.cheap.baseUrl} />}
          </div>
        ) : (
          <div className="text-black/40 text-xs">Cheap LLM not configured</div>
        )}
        {settings?.expensive ? (
          <div>
            <div className="text-xs font-black uppercase text-primary mb-1">Expensive (Executor)</div>
            <InfoRow label="Provider" value={settings.expensive.provider} />
            <InfoRow label="Model" value={settings.expensive.model} />
            {settings.expensive.baseUrl && <InfoRow label="Base URL" value={settings.expensive.baseUrl} />}
          </div>
        ) : (
          <div className="text-black/40 text-xs">Expensive LLM not configured</div>
        )}
      </Section>

      <Section title={`Registered Tools (${tools.length})`}>
        {tools.length === 0 ? (
          <div className="text-black/40 text-xs">No tools registered</div>
        ) : (
          <table className="w-full text-xs">
            <thead>
              <tr>
                <th className="text-left p-2 border-b-2 border-black text-black/40 font-black uppercase text-[10px] tracking-wider">Name</th>
                <th className="text-left p-2 border-b-2 border-black text-black/40 font-black uppercase text-[10px] tracking-wider">Description</th>
                <th className="text-left p-2 border-b-2 border-black text-black/40 font-black uppercase text-[10px] tracking-wider">Read-only</th>
                <th className="text-left p-2 border-b-2 border-black text-black/40 font-black uppercase text-[10px] tracking-wider">Danger</th>
              </tr>
            </thead>
            <tbody>
              {tools.map((tool) => (
                <tr key={tool.name} className="border-b border-black/10">
                  <td className="p-2"><code className="font-mono text-[11px] bg-surface-high px-1 border border-black">{tool.name}</code></td>
                  <td className="p-2">{tool.description}</td>
                  <td className="p-2">{tool.isReadOnly ? "Yes" : "No"}</td>
                  <td className="p-2"><DangerBadge level={tool.dangerLevel} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Section>

      <Section title={`Loaded Agents (${agents.length})`}>
        {agents.length === 0 ? (
          <div className="text-black/40 text-xs">No agents loaded</div>
        ) : (
          <table className="w-full text-xs">
            <thead>
              <tr>
                <th className="text-left p-2 border-b-2 border-black text-black/40 font-black uppercase text-[10px] tracking-wider">Name</th>
                <th className="text-left p-2 border-b-2 border-black text-black/40 font-black uppercase text-[10px] tracking-wider">Description</th>
                <th className="text-left p-2 border-b-2 border-black text-black/40 font-black uppercase text-[10px] tracking-wider">Model</th>
                <th className="text-left p-2 border-b-2 border-black text-black/40 font-black uppercase text-[10px] tracking-wider">Tools</th>
              </tr>
            </thead>
            <tbody>
              {agents.map((agent) => (
                <tr key={agent.name} className="border-b border-black/10">
                  <td className="p-2"><code className="font-mono text-[11px] bg-surface-high px-1 border border-black">{agent.name}</code></td>
                  <td className="p-2">{agent.description}</td>
                  <td className="p-2"><ModelBadge model={agent.model} /></td>
                  <td className="p-2">{agent.tools.join(", ") || "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Section>
    </div>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="mb-7 bg-white border-2 border-black p-5">
      <h2 className="font-headline font-black text-sm uppercase tracking-tight mb-3">{title}</h2>
      {children}
    </div>
  );
}

function InfoRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex gap-3 mb-1.5 text-xs leading-relaxed">
      <span className="text-black/40 min-w-[100px] font-bold uppercase">{label}:</span>
      <span className="text-on-surface">{value}</span>
    </div>
  );
}

function DangerBadge({ level }: { level: string }) {
  const styles: Record<string, string> = {
    safe: "bg-tertiary-container text-black",
    normal: "bg-primary-container text-black",
    dangerous: "bg-secondary-container text-black",
  };
  return (
    <span className={`px-2 py-0.5 border border-black text-[10px] font-black uppercase ${styles[level] ?? styles.normal}`}>
      {level}
    </span>
  );
}

function ModelBadge({ model }: { model: string }) {
  const isExpensive = model === "expensive";
  return (
    <span className={`px-2 py-0.5 border border-black text-[10px] font-black uppercase ${isExpensive ? "bg-primary-container" : "bg-surface-high"}`}>
      {model}
    </span>
  );
}
```

- [ ] **Step 2: Verify typecheck + lint**

Run: `bun run typecheck && bun run lint`
Expected: All pass.

- [ ] **Step 3: Commit**

```bash
git add packages/web/src/pages/settings/SettingsPage.tsx
git commit -m "style: rewrite Settings page with Neo-Brutalism Tailwind classes"
```

---

### Task 7: Thread Panel + Message Components + Markdown

**Files:**
- Modify: `packages/web/src/components/layout/ThreadPanel.tsx`
- Modify: `packages/web/src/components/message/MessageList.tsx`
- Modify: `packages/web/src/components/message/MessageItem.tsx`
- Modify: `packages/web/src/components/message/MessageAvatar.tsx`
- Modify: `packages/web/src/components/markdown/CodeBlock.tsx`

- [ ] **Step 1: Fix ThreadPanel.tsx**

Line 28: `font-[Space_Grotesk]` → `font-headline`
Line 29: `text-zinc-500` → `text-black/40`
Line 35: `hover:bg-zinc-100` → `hover:bg-surface-high`
Line 44: `text-zinc-400` → `text-black/40`
Line 57: Add focus hard shadow: after `focus:ring-0 focus:outline-none` add `focus:shadow-[4px_4px_0_0_var(--color-primary-fixed)]`

Full line 57 becomes:
```tsx
className="w-full border-2 border-black px-4 py-2 text-sm font-medium focus:ring-0 focus:outline-none focus:shadow-[4px_4px_0_0_var(--color-primary-fixed)]"
```

- [ ] **Step 2: Fix MessageList.tsx**

Line 19: `border-4` → `border-2` (empty state icon box — too thick per spec)
Line 22: `font-[Space_Grotesk]` → `font-headline`
Line 23: `text-zinc-600` → `text-black/40`

- [ ] **Step 3: Fix MessageItem.tsx**

Line 23: `text-zinc-400` → `text-black/40`
Line 39: `text-zinc-400` → `text-black/40`  (agent description)
Line 43: `text-zinc-400` → `text-black/40`  (time)

- [ ] **Step 4: Fix MessageAvatar.tsx — keep agent colors as-is**

Note: The agent avatar colors (`bg-emerald-200`, `bg-sky-200`, etc.) are intentional accent colors per design. Only fix the fallback:

Line 21: `bg-zinc-200` → `bg-surface-highest`

No change to the COLORS map — these are per-agent identity colors, not design system violations.

- [ ] **Step 5: Fix CodeBlock.tsx**

Line 17: `border border-zinc-700` → `border-2 border-black` (copy button border)

No changes to `bg-zinc-950` / `text-zinc-300` — dark code blocks are per spec.

- [ ] **Step 6: Verify typecheck + lint**

Run: `bun run typecheck && bun run lint`
Expected: All pass.

- [ ] **Step 7: Commit**

```bash
git add packages/web/src/components/layout/ThreadPanel.tsx packages/web/src/components/message/ packages/web/src/components/markdown/CodeBlock.tsx
git commit -m "style: align Thread, Message, and Markdown components with Neo-Brutalism design"
```

---

## Final Verification

- [ ] **Run full quality gate**

```bash
bun run check
```

Expected: lint + typecheck + test all pass.

- [ ] **Visual inspection**

Open http://localhost:5173 and check each page:
1. Sidebar — yellow active states, font-headline headers, consistent borders
2. Channel page — input focus hard shadow (not ring), proper tab underlines
3. Agent pages — no broken CSS classes, tabs styled correctly
4. Task board — neo-brutalist input and button, correct status colors
5. Settings — no inline styles, all neo-brutalist cards and tables
6. Thread panel — hard shadow on reply input focus, correct fonts
