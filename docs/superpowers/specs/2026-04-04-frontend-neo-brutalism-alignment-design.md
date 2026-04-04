# Frontend Neo-Brutalism Alignment Design

## Problem

Current frontend has styling inconsistencies with the design system defined in `design/DESIGN.md`:
- Settings page uses inline styles, rounded corners, and a different color palette
- Agent/Task components reference non-existent CSS variables (`border-sidebar`, `text-text-primary`, `bg-sidebar`)
- Focus states use soft `ring` shadows instead of hard offset shadows
- Some components don't follow the 0px border-radius, 2px black border conventions

## Design Reference

The authoritative design system is **"Editorial Neo-Brutalism"** documented in `design/DESIGN.md` with a visual reference in `design/screen.png` and HTML reference in `design/code.html`.

Core principles:
- **0px border-radius** on everything ("The Sharp Edge")
- **2-3px solid black borders** for structural containers
- **Hard offset shadows** (`2px 2px 0 0 rgba(0,0,0,1)`), no soft drop shadows
- **Background color layering** for depth (surface → surface-container → surface-container-high)
- **No 1px grey dividers** — use background color shifts instead
- **Dual typeface**: `Space Grotesk` (headlines, uppercase) + `Inter` (body)
- **Primary yellow** (`#ffeb3b`) for active states, CTAs, and highlights

## Scope

- All pages: Channel, Agent, Task, Settings, Thread Panel
- Desktop only (>= 1280px), no responsive/mobile adaptation
- Keep Material Symbols Outlined (set `wght 500` for thicker strokes)
- No new component library — use Tailwind utility classes + CSS custom utilities

## Solution

### Phase 1: Global Style Infrastructure

**File: `packages/web/src/styles/globals.css`**

1. Add missing CSS variables to `@theme`:
   - `--color-border: #000000`
   - `--color-sidebar: var(--color-primary-container)` → `#ffeb3b`
   - `--color-sidebar-text: #000000`
   - `--color-text-primary: var(--color-on-surface)` → `#3a382c`

2. Add component utility classes in `@layer components`:
   - `.neo-shadow` — `box-shadow: 2px 2px 0 0 rgba(0,0,0,1)`
   - `.neo-shadow-active` — hover: `translate(-2px, -2px)`, active: `translate(0,0) shadow-none`
   - `.neo-input` — `border-2 border-black rounded-none`, focus: 4px offset hard shadow in `primary-fixed`
   - `.neo-btn-primary` — yellow bg + black border + hard shadow + hover offset
   - `.neo-btn-secondary` — white bg + black border + hard shadow + hover offset

3. Update Material Symbols global `font-variation-settings` to `wght 500`

### Phase 2: Sidebar

**Files: `Sidebar.tsx`, `SidebarHeader.tsx`, `SidebarChannels.tsx`, `SidebarAgents.tsx`, `SidebarUserFooter.tsx`**

- Brand title: `NEXORA` in uppercase + `Space Grotesk` + `font-black`
- Active nav item: `bg-white border-2 border-black font-black translate-x-1 translate-y-1`
- Section headers: `text-[10px] font-black uppercase tracking-[0.2em] text-black/40`
- Footer: `border-t-2 border-black`

### Phase 3: Channel Page

**Files: `ChannelView.tsx`, `ChannelTopBar.tsx`, `ChannelTabs.tsx`**

- TopBar title: `headline-font font-black text-xl uppercase tracking-tight`
- Tab active state: bottom `border-b-2 border-primary-container` (not ring/shadow)
- Message input: 2px black border, focus → 4px offset hard shadow, remove `ring-4`
- Send button: yellow bg + hard shadow + hover translate(-2px, -2px)

### Phase 4: Agent Page

**Files: `AgentView.tsx`, `AgentTabs.tsx`, `AgentChat.tsx`, `AgentWorkspace.tsx`, `AgentProfile.tsx`, `AgentSkills.tsx`**

- Replace all non-existent CSS variable references:
  - `border-sidebar` → `border-black`
  - `text-text-primary` → `text-on-surface`
  - `bg-sidebar` → `bg-primary-container`
- Tab styling: same pattern as ChannelTabs (border-b-2 active indicator)
- Workspace/Profile/Skills: Neo-Brutalism card style (2px black border, 0 radius, bg color layering)

### Phase 5: Task Components

**Files: `TaskBoard.tsx`, `TaskCard.tsx`, `TaskFilters.tsx`, `TaskStatusBadge.tsx`**

- Replace non-existent variables (`border-border` → `border-black`, `bg-sidebar` → `bg-primary-container`)
- TaskStatusBadge: rectangular (0 radius), use design system colors
- TaskCard: 2px black border, surface-container background
- Column headers: `headline-font uppercase`

### Phase 6: Settings Page (Full Restyle)

**File: `SettingsPage.tsx` (or related settings files)**

- Remove ALL inline `style={{}}` attributes
- Replace with Tailwind classes using design system tokens
- Form inputs: `.neo-input` style
- Buttons: `.neo-btn-primary` / `.neo-btn-secondary`
- Background: `bg-surface` / `bg-surface-low` (not `#f5f5f7`)
- All border-radius: 0px

### Phase 7: Thread Panel & Markdown

**Files: `ThreadPanel.tsx`, `MarkdownRenderer.tsx`, `CodeBlock.tsx`**

- ThreadPanel header: `bg-surface-high`, close button with 2px black border
- Reply input: `.neo-input` style
- Code blocks: dark bg + `border-2 border-black`
- Inline code: `rgba(0,0,0,.06)` bg + 1px border (already correct)

## Non-Goals

- No responsive/mobile layout
- No new component library or abstraction layer
- No icon library change
- No functionality changes — purely visual alignment

## Testing

- Visual inspection of each page after changes
- Run `bun run typecheck` and `bun run lint` to ensure no regressions
- Compare against `design/screen.png` reference
