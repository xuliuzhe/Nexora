# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Communication Language

**IMPORTANT**: Always respond in Chinese (中文) when working in this repository.

## Project Overview

**Nexora (灵枢) v2** is a personal AI workstation web service driven by Feishu chat, with a capability crystallization mechanism. Built with Bun + Hono + React 19.

- **Design spec**: `docs/superpowers/specs/2026-04-03-nexora-v2-design.md`
- **Implementation plan**: `docs/superpowers/plans/2026-04-03-nexora-v2-implementation.md`

> Note: `src/` contains legacy v1 Electron code (not actively developed). `claude-code-main/` contains CCB reference source. All v2 code lives in `packages/`.

## v2 Development Commands

### Development
- `bun run dev` - Start server with hot reload
- `bun run dev:web` - Start frontend dev server

### Quality
- `bun run lint` - Run Biome lint + format check
- `bun run lint:fix` - Auto-fix lint + format issues
- `bun run typecheck` - Type check all packages
- `bun run test` - Run all tests
- `bun run check` - Full quality gate (lint + typecheck + test)

### Building
- `bun run build` - Build all packages

## v2 Architecture

### Monorepo Structure
- `packages/server/` - Hono web server (engine, agents, storage, routes)
- `packages/web/` - React SPA (Arco Design)
- `packages/shared/` - Shared types and Zod schemas

### Key Concepts
- **Two execution paths**: Workflow engine (deterministic) + QueryEngine (LLM-driven free tasks)
- **Agent = QueryEngine + tools + memory** (data-driven YAML config, no inheritance)
- **Agent dispatch via AgentTool** (agents call agents like tools)
- **File-based storage**: JSONL (conversations, traces, cost), Markdown (memory), YAML (config)
- **Three-tier cost model**: Script execution ($0) → Cheap model ($low) → Expensive model ($high)

## Coding Standards

### Hard Limits (enforced by Biome)
- **File size**: max 300 lines (split if larger)
- **Function size**: max 50 lines (extract if larger)
- **Cognitive complexity**: max 15 (refactor nested logic)
- **Function parameters**: max 4 (use options object for more)

### Design Principles
- **Single Responsibility**: One file does one thing. `jsonl.ts` handles JSONL I/O, nothing else.
- **Open/Closed**: New tools via `buildTool()` registration, new agents via YAML. Engine code doesn't change.
- **Dependency Inversion**: QueryEngine takes `LLMClient` interface, not a concrete provider. ChatService takes `ConversationStore`, not a storage implementation.
- **Composition over Inheritance**: Agent = QueryEngine + tools + memory (composition). No BaseAgent → SubAgent chains.
- **YAGNI**: Don't build abstractions for hypothetical future needs. If it's not needed now, don't write it.

### File Organization
- Files that change together should live together (split by responsibility, not by technical layer)
- Prefer smaller, focused files over large ones
- Follow existing patterns in the codebase

### Testing
- TDD: Write failing test → Implement → Verify pass → Commit
- Tests use temp directories (`mkdtemp`) for file isolation
- Each test file is independent, no shared state

### Testing
- `npm run pretest` - Rebuild better-sqlite3 for testing environment
- `npm run test` - Run all tests once
- `npm run test:watch` - Run tests in watch mode
- `vitest run <path>` - Run a specific test file (e.g., `vitest run tests/unit/agent/director-agent.test.ts`)

### Type Checking
- `npm run typecheck` - Type check both Node and Web TypeScript configurations

## Architecture

### Three-Process Electron Architecture

1. **Main Process** (`src/main/`) - Node.js backend with database, LLM clients, worker pool, and IPC bridges
2. **Preload** (`src/preload.ts`) - Context-isolated IPC bridge between main and renderer
3. **Renderer Process** (`src/renderer/`) - React UI with routing, hooks, and Arco Design components

### Core Systems

#### 1. Agent System (`src/main/agent/`) - Three-Tier Hierarchy
The system uses a hierarchical agent architecture with three levels:

- **DirectorAgent** (顶层): User-facing entry point, routes high-level requests to appropriate managers
  - Uses intent classification to determine which manager should handle the task
  - Manages the overall workflow and coordinates between managers

- **ManagerAgent** (中层): Domain-specific coordinators that delegate to worker agents
  - **ResearchManager**: Research and information gathering (ResearchAgent, SummaryAgent)
  - **DevManager**: Software development tasks (CodingAgent, FileAgent, TestAgent)
  - **ContentManager**: Content creation and design (DesignAgent)
  - **DataManager**: Data processing and visualization (ETLAgent, VizAgent)

- **WorkerAgent** (底层): Specialized executors for specific tasks
  - Each worker has a focused domain and specific tool access
  - Workers communicate via AgentBus event system

**Key Components**:
- **AgentBus**: Event-driven communication bus connecting all agents in the hierarchy
- **WorkerPool**: Multi-threaded execution of agent tasks in isolated worker threads
  - Workers run in `src/main/worker/AgentWorkerEntry.ts` (built as standalone CJS bundle)
  - Communication via WorkerProtocol (WorkerInbound/WorkerOutbound messages)
  - Tool requests sent to main thread for execution

#### 2. Database Layer (`src/main/database/`)
- **SQLite** via better-sqlite3 with migrations support (current schema: v8)
- **Schema Tables**:
  - Core: users, workspaces, user_channels
  - Agents: agents, agent_skills (v7+: replaces agent_configs)
  - Chat: chat_rooms, chat_messages, conversations, messages
  - Memory: memories (with FTS5), agent_memories
  - Skills: skills, skill_versions, skill_update_proposals
  - Logging: traces, spans (v6+: replaces task_logs)
- **Repositories**: Type-safe data access patterns in `repositories/` directory
- **FTS5 Search**: Full-text search on memories with triggers for auto-sync
- **Legacy Tables**: `_legacy_task_logs`, `_legacy_agent_configs`, `_legacy_skill_configs` (kept for reference)

#### 3. LLM Integration (`src/main/llm/`)
- **Dual Client Architecture**:
  - Router client (cheap model for intent classification and routing)
  - Executor client (strong model for actual task execution)
- **ClaudeClient**: Anthropic API integration with streaming support
- **RotatingClient**: Auto-fallback across multiple API keys
- **CostTracker**: Token usage and cost tracking per user/workspace

#### 4. Memory System (`src/main/memory/`)
- **LongTermMemory**: Persistent memories stored in database with categories (summary, preference, knowledge, experience)
- **ShortTermMemory**: In-memory conversation context
- **AgentMemory**: Agent-specific memory store for cross-session knowledge
- **MemoryRetriever**: Combines short-term, long-term, and agent memory with relevance scoring
- **MemorySummarizer**: Extracts and summarizes important information from conversations
- **MemoryExtractor**: Extracts structured facts from conversations
- **MemoryUpdateQueue**: Asynchronous batch processing of memory updates

#### 5. Skill System (`src/main/skill/`)
- **SkillLoader**: Loads skills from filesystem and database
- **SkillRepository**: Manages skill CRUD operations with versioning support
- **Skill Features**:
  - Version history tracking via skill_versions table
  - Update proposals for collaborative skill improvement (skill_update_proposals)
  - Agent-skill bindings via agent_skills junction table
  - File-based and database-based skill sources
  - ProposeSkillUpdateTool for agents to suggest skill improvements

#### 6. Channel System (`src/main/channel/`)
- **ChannelManager**: Multi-channel messaging support (currently Feishu/Lark)
- **SessionManager**: Manages user sessions across channels and workspaces
- **Plugins**: Extensible channel plugins in `plugins/` directory

#### 7. Tool System (`src/main/tool/`)
- **ToolRegistry**: Central registry for tools available to agents
- **Builtin Tools**: RunCommandTool, FileOperationTool, HttpRequestTool, ProposeSkillUpdateTool
- Tools can be restricted per agent via allowed_tools configuration

#### 8. Logging System (`src/main/log/`)
- **TraceLogger**: Hierarchical trace/span logging system (replaces old TaskLogger)
- **Traces**: Top-level execution records linked to conversations or chat rooms
- **Spans**: Nested execution steps with types (agent_run, tool_call, llm_call)
- Stores timing, token usage, and execution metadata for debugging and cost analysis

#### 9. IPC Bridge (`src/main/bridge/`)
- Type-safe IPC communication between main and renderer
- Bridges registered in `registerAllBridges()` for database access, agent control, cost tracking
- Event emitters for real-time updates (tool progress, notifications, trace updates)
- Bridge modules: agentBridge, chatBridge, skillBridge, traceBridge, etc.

#### 10. Chat Service (`src/main/chat/`)
- **ChatService**: Direct UI chat interface bypassing channels
- **ChatEventEmitter**: Streams agent responses to renderer in real-time
- Supports agent selection per chat room

### Frontend Architecture (`src/renderer/`)

- **React 19** with react-router for navigation
- **Arco Design** component library
- **UnoCSS** for utility-first styling
- **SWR** for data fetching and caching
- **Custom hooks** (`hooks/`) for IPC communication, chat state, theme management
- **Pages**: Dashboard, ChatRoom, Settings, AgentConfig, AgentDetail, Memory, TaskLogs (now Traces)

## Key Configuration

### Environment Variables
All configuration is loaded in `src/main/index.ts`:
- `NEXORA_DB_PATH` - Database file path (default: userData/nexora.db)
- `NEXORA_ROUTER_PROVIDER` - Router LLM provider (default: codeplan)
- `NEXORA_ROUTER_API_KEYS` - Comma-separated API keys for router
- `NEXORA_ROUTER_BASE_URL` - Router API base URL
- `NEXORA_ROUTER_MODEL` - Router model name
- `NEXORA_EXECUTOR_PROVIDER` - Executor LLM provider (default: claude)
- `NEXORA_EXECUTOR_API_KEYS` - Comma-separated API keys for executor
- `NEXORA_EXECUTOR_BASE_URL` - Executor API base URL (default: https://api.anthropic.com)
- `NEXORA_EXECUTOR_MODEL` - Executor model (default: claude-3-5-sonnet-20241022)
- `NEXORA_FEISHU_*` - Feishu/Lark channel configuration
- `NEXORA_WORKER_POOL_SIZE` - Number of worker threads (default: 3)

### Build Configuration
- `electron.vite.config.ts`: Main build config with custom `buildWorkerEntryPlugin` for worker bundle
  - Separates AgentWorkerEntry into standalone CJS bundle at `out/main/lib/AgentWorkerEntry.js`
  - Uses esbuild for worker compilation to ensure zero dependency on main bundle
- `tsconfig.json` / `tsconfig.node.json` / `tsconfig.web.json`: TypeScript configs for different environments
- `vitest.config.ts`: Test configuration with path aliases (@main, @shared)

## Important Implementation Notes

### 1. Native Dependency Management
better-sqlite3 requires native compilation. **Always rebuild after npm install or before testing**:
- Development: `npm run dev:rebuild`
- Testing: `npm run pretest` (auto-runs before test)

### 2. Agent Hierarchy and Registration
- **Three-tier system**: Director → Manager → Worker
- New managers must be registered in `bootstrap.ts` directorFactory
- New workers must be registered under their parent manager
- Each manager defines domain-specific workers (e.g., DevManager manages CodingAgent, FileAgent, TestAgent)
- Call `director.registerHierarchy()` after all managers/workers are registered
- Call `director.refreshClassifier()` to update intent classification

### 3. Worker Pool Isolation
- AgentWorkerEntry is bundled separately as standalone CJS to ensure zero dependency on main bundle
- Tool execution happens in main thread, not workers
- Workers communicate via WorkerProtocol messages (WorkerInbound/WorkerOutbound)
- WorkerPool handles thread lifecycle and message routing

### 4. Database Schema Evolution
- Current schema version: **v8** (as of migrations.ts)
- Migration history tracked in schema_version table
- **Add new migrations sequentially** in `migrations.ts`: migrateV8ToV9, etc.
- Legacy tables prefixed with `_legacy_` are kept for reference, not actively used
- Key schema changes:
  - v5: Added skills system
  - v6: Added traces/spans system (replaced task_logs)
  - v7: Added agents table (replaced agent_configs)
  - v8: Added agent_name to chat_rooms

### 5. Workspace Isolation
All data (conversations, memories, agent configs, skills) is scoped to workspaces for multi-tenant support. Always include workspaceId when querying user-specific data.

### 6. IPC Type Safety
- IPC channels defined in `src/shared/ipcChannels.ts`
- When adding new IPC methods:
  1. Add constant to IPC object in ipcChannels.ts
  2. Implement handler in appropriate bridge file (e.g., agentBridge.ts)
  3. Register bridge in `registerAllBridges()` or specific register function
  4. Update preload.ts to expose the channel
- Event channels (EVENT_*) are one-way: main → renderer

### 7. Agent Configuration and Skills
- Agents are now stored in `agents` table (not agent_configs)
- Agent properties: role (director/manager/executor), allowed_tools, execution mode, llm overrides
- Skills can be bound to agents via agent_skills junction table
- Skills support versioning and collaborative update proposals

### 8. Trace-Based Logging
- Use TraceLogger instead of deprecated AgentLogger/TaskLogger
- Traces represent top-level executions (linked to conversations or chat rooms)
- Spans represent nested steps within a trace (agent runs, tool calls, LLM calls)
- Automatically tracks timing, tokens, and metadata
- Access via traceBridge IPC: TRACE_LIST, TRACE_GET, SPAN_DETAIL

### 9. Streaming Responses
- Chat responses stream via `IPC.CHAT_EVENT` channel
- Use ChatEventEmitter for emitting updates from main process
- Agent activity events stream via `IPC.EVENT_AGENT_ACTIVITY`
- Tool progress events stream via `IPC.EVENT_TOOL_PROGRESS`

### 10. Tool Registry and Restrictions
- Tools must implement the Tool interface
- Register tools in ToolRegistry before making them available
- Tools can be restricted per agent via `allowed_tools` array in agent configuration
- ProposeSkillUpdateTool allows agents to suggest improvements to existing skills
