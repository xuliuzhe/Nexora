# Frontend Neo-Brutalism Alignment Design

## Problem

Current frontend has styling inconsistencies with the design system defined in `design/DESIGN.md`:
- Settings page uses inline styles, rounded corners, and a different color palette
- Agent/Task components reference non-existent CSS variables (`border-sidebar`, `text-text-primary`, `text-text-muted`, `bg-sidebar`, `bg-sidebar-hover`, `text-sidebar-text`)
- Focus states use soft `ring` shadows instead of hard offset shadows
- Some components use `rounded` / `bg-gray-100` / `hover:bg-zinc-100` — not in the design system
- Some components don't follow the 0px border-radius, 2px black border conventions

## Design Reference

The authoritative design system is **"Editorial Neo-Brutalism"** documented in `design/DESIGN.md` with a visual reference in `design/screen.png` and HTML reference in `design/code.html`.

**Authority hierarchy**: `DESIGN.md` is the canonical source. When `code.html` differs from `DESIGN.md`, follow `DESIGN.md`. The HTML reference is a visual guide, not a spec override.

Core principles:
- **0px border-radius** on everything ("The Sharp Edge") — exception: `rounded-full` for human user status dots only
- **2-3px solid black borders** for structural containers
- **Hard offset shadows** (`2px 2px 0 0 rgba(0,0,0,1)`), no soft drop shadows
- **Background color layering** for depth (surface → surface-container → surface-container-high)
- **No 1px grey dividers** — use background color shifts instead
- **Dual typeface**: `Space Grotesk` (headlines, uppercase) + `Inter` (body)
- **Primary yellow** (`#ffeb3b`) for active states, CTAs, and highlights

## Scope

- All pages: Channel, Agent, Task, Settings, Thread Panel
- Desktop only (>= 1280px), no responsive/mobile adaptation
- Keep Material Symbols Outlined (keep `wght 400` per HTML reference; thicker strokes achieved via `GRAD` and size)
- No new component library — use Tailwind utility classes + CSS custom utilities

## Global Variable Replacement Map

All non-existent CSS variable references must be replaced with design system tokens. **Do not create alias variables** — replace directly at every call site:

| Non-existent class | Replace with | Rationale |
|---|---|---|
| `border-border` | `border-black` | 2px black borders per DESIGN.md |
| `border-sidebar` | `border-black` | Same — structural border |
| `bg-sidebar` | `bg-primary-container` | Sidebar yellow = `#ffeb3b` |
| `bg-sidebar-hover` | `hover:bg-white/50` | Per HTML reference sidebar hover |
| `text-sidebar-text` | `text-black` | Sidebar text is black |
| `text-text-primary` | `text-on-surface` | Main text color `#3a382c` |
| `text-text-muted` | `text-black/40` | Muted text per sidebar section headers |
| `bg-gray-100` | `bg-surface-high` | Use design system surface token |
| `hover:bg-zinc-100` | `hover:bg-surface-high` | Use design system hover token |
| `rounded` (on cards/containers) | remove (0px is default) | "The Sharp Edge" rule |

## Solution

### Phase 1: Global Style Infrastructure

**File: `packages/web/src/styles/globals.css`**

1. Add missing CSS variable to `@theme`:
   - `--color-primary-fixed: #ffeb3b` (used in focus shadows and active accents, referenced in DESIGN.md but missing from current `@theme`)

2. Existing `.neo-shadow` class (already defined in `globals.css`): keep as-is. Its current behavior — `:active { transform: translate(2px, 2px); box-shadow: none }` — simulates "pressing into" the surface, which matches DESIGN.md's "physical press" language.

3. Add component utility classes in `@layer components`:

   ```css
   .neo-input {
     border: 2px solid #000;
     border-radius: 0;
     background: white;
   }
   .neo-input:focus, .neo-input:focus-within {
     background: var(--color-surface-lowest);
     box-shadow: 4px 4px 0 0 var(--color-primary-fixed);
   }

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
     transition: transform 0.1s;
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
     /* Same as primary but white background */
     background: white;
     border: 2px solid #000;
     padding: 8px 16px;
     font-family: 'Inter', sans-serif;
     font-weight: 700;
     font-size: 12px;
     text-transform: uppercase;
     letter-spacing: 0.05em;
     box-shadow: 2px 2px 0 0 rgba(0,0,0,1);
     transition: transform 0.1s;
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

4. Font-related `@layer` classes for convenience:
   ```css
   .headline-font { font-family: 'Space Grotesk', sans-serif; }
   ```
   (Already exists if present; verify and keep.)

### Phase 2: Sidebar

**Files: `Sidebar.tsx`, `SidebarHeader.tsx`, `SidebarChannels.tsx`, `SidebarAgents.tsx`, `SidebarUserFooter.tsx`**

- Brand title: `NEXORA` in uppercase + `font-headline` + `font-black`
- Active nav item: `bg-white border-2 border-black font-black text-black translate-x-1 translate-y-1` (follows HTML reference pattern — white bg to contrast against yellow sidebar)
- Inactive hover: `hover:bg-white/50`
- Section headers: `text-[10px] font-black uppercase tracking-[0.2em] text-black/40`
- Footer: `border-t-2 border-black`
- Human status dots: keep `rounded-full` (only exception to 0px radius rule)
- Agent status dots: square (no rounding)

### Phase 3: Channel Page

**Files: `ChannelView.tsx`, `ChannelTopBar.tsx`, `ChannelTabs.tsx`**

- TopBar title: `font-headline font-black text-xl uppercase tracking-tight`
- Tab active state: `border-b-2 border-primary-container` underline indicator, `font-medium text-black`
- Tab inactive: `text-zinc-500 hover:text-black`
- Message input container: `bg-white border-2 border-black`, on `focus-within`: add `shadow-[4px_4px_0_0_var(--color-primary-fixed)]`, remove any `ring-*` classes
- Send button: `neo-btn-primary` style (yellow bg, hard shadow, hover offset)
- Replace any `hover:bg-zinc-100` with `hover:bg-surface-high`

### Phase 4: Agent Page

**Files: `AgentView.tsx`, `AgentTopBar.tsx`, `AgentTabs.tsx`, `AgentChat.tsx`, `AgentWorkspace.tsx`, `AgentProfile.tsx`, `AgentSkills.tsx`**

- Apply global variable replacement map (see table above) across all files
- `AgentTopBar.tsx`: replace `bg-[#fffbff]` → `bg-surface`, `font-[Space_Grotesk]` → `font-headline`
- Tab styling: same pattern as ChannelTabs (`border-b-2` active indicator)
- Workspace file list / Profile config / Skills cards: `border-2 border-black` containers, `bg-surface-high` for alternating sections, remove all `rounded` classes
- Replace `bg-gray-100` → `bg-surface-high`

### Phase 5: Task Components

**Files: `TaskBoard.tsx`, `TaskCard.tsx`, `TaskFilters.tsx`, `TaskStatusBadge.tsx`**

- Apply global variable replacement map across all files
- TaskStatusBadge: rectangular (remove `rounded`), colors mapped to design system:
  - pending → `bg-surface-highest text-on-surface`
  - in_progress → `bg-primary-container text-black`
  - blocked → `bg-orange-200 text-black` (keep — acceptable accent)
  - done → `bg-tertiary-container text-black`
- TaskCard: `border-2 border-black bg-surface-container`
- TaskFilters buttons: `neo-btn-secondary` style
- Column headers: `font-headline uppercase font-black`

### Phase 6: Settings Page (Full Restyle)

**File: Settings route file(s)**

- Remove ALL inline `style={{}}` attributes
- Replace with Tailwind classes using design system tokens:
  - Background: `bg-surface` (not `#f5f5f7`)
  - Cards/sections: `border-2 border-black bg-surface-container`
  - Form inputs: apply `.neo-input` class (2px black border, 0 radius, focus hard shadow)
  - Save/action buttons: `.neo-btn-primary`
  - Cancel/secondary buttons: `.neo-btn-secondary`
  - All `borderRadius` → 0px (remove rounded corners)
  - Section titles: `font-headline uppercase font-black`

### Phase 7: Thread Panel & Markdown

**Files: `ThreadPanel.tsx`, `MarkdownRenderer.tsx`, `CodeBlock.tsx`**

- ThreadPanel header: `bg-surface-high` background, close button `border-2 border-black bg-white`
- `font-[Space_Grotesk]` → `font-headline` in ThreadPanel
- Reply input: `border-2 border-black`, on focus add `shadow-[4px_4px_0_0_var(--color-primary-fixed)]`
- Code blocks: dark bg + `border-2 border-black` (already mostly correct)
- Inline code: `rgba(0,0,0,.06)` bg + 1px border (already correct, no change)

## Non-Goals

- No responsive/mobile layout
- No new component library or abstraction layer
- No icon library change
- No functionality changes — purely visual alignment

## Testing

- Visual inspection of each page after changes
- Run `bun run typecheck` and `bun run lint` to ensure no regressions
- Compare against `design/screen.png` reference
