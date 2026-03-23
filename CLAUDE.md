# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Communication Language

**IMPORTANT**: Always respond in Chinese (中文) when working in this repository.

## Project Overview

**Nexora (灵枢)** is a multi-user, multi-agent collaborative AI assistant desktop platform built with Electron, React, and TypeScript. It features a dual LLM architecture (cheap router + strong executor), a worker thread pool for agent execution, and multi-channel support (Feishu/Lark).

## Development Commands

### Development
- `npm run dev` - Start development mode with hot reload
- `npm run dev:rebuild` - Rebuild native dependencies (better-sqlite3) and start dev mode

### Building
- `npm run build` - Build the application for production

### Testing
- `npm run pretest` - Rebuild better-sqlite3 for testing environment
- `npm run test` - Run all tests once
- `npm run test:watch` - Run tests in watch mode

### Type Checking
- `npm run typecheck` - Type check both Node and Web TypeScript configurations

## Architecture

### Three-Process Electron Architecture

1. **Main Process** (`src/main/`) - Node.js backend with database, LLM clients, worker pool, and IPC bridges
2. **Preload** (`src/preload.ts`) - Context-isolated IPC bridge between main and renderer
3. **Renderer Process** (`src/renderer/`) - React UI with routing, hooks, and Arco Design components

### Core Systems

#### 1. Agent System (`src/main/agent/`)
- **CoordinatorAgent**: Routes tasks to specialized sub-agents using intent classification
- **SubAgents**: Builtin agents (CodingAgent, ResearchAgent, FileAgent, SummaryAgent) registered in AgentRegistry
- **AgentBus**: Event-driven communication between coordinator and sub-agents
- **WorkerPool**: Multi-threaded execution of agent tasks in isolated worker threads
  - Workers run in `src/main/worker/AgentWorkerEntry.ts` (built as standalone CJS bundle)
  - Communication via WorkerProtocol (WorkerInbound/WorkerOutbound messages)
  - Tool requests sent to main thread for execution

#### 2. Database Layer (`src/main/database/`)
- **SQLite** via better-sqlite3 with migrations support
- **Schema**: users, workspaces, conversations, messages, memories (with FTS5), agent_configs, task_logs, chat_rooms, chat_messages
- **Repositories**: Type-safe data access patterns in `repositories/` directory
- **FTS5 Search**: Full-text search on memories with triggers for auto-sync

#### 3. LLM Integration (`src/main/llm/`)
- **Dual Client Architecture**:
  - Router client (cheap model for intent classification and routing)
  - Executor client (strong model for actual task execution)
- **ClaudeClient**: Anthropic API integration with streaming support
- **CostTracker**: Token usage and cost tracking per user/workspace

#### 4. Memory System (`src/main/memory/`)
- **LongTermMemory**: Persistent memories stored in database with categories (summary, preference, knowledge, experience)
- **ShortTermMemory**: In-memory conversation context
- **MemoryRetriever**: Combines short-term and long-term retrieval with relevance scoring
- **MemorySummarizer**: Extracts and summarizes important information from conversations

#### 5. Channel System (`src/main/channel/`)
- **ChannelManager**: Multi-channel messaging support (currently Feishu/Lark)
- **SessionManager**: Manages user sessions across channels and workspaces
- **Plugins**: Extensible channel plugins in `plugins/` directory

#### 6. Tool System (`src/main/tool/`)
- **ToolRegistry**: Central registry for tools available to agents
- **Builtin Tools**: RunCommandTool, FileOperationTool, HttpRequestTool
- Tools can be restricted per agent via capabilities configuration

#### 7. IPC Bridge (`src/main/bridge/`)
- Type-safe IPC communication between main and renderer
- Bridges registered in `registerAllBridges()` for database access, agent control, cost tracking
- Event emitters for real-time updates (tool progress, notifications)

#### 8. Chat Service (`src/main/chat/`)
- **ChatService**: Direct UI chat interface bypassing channels
- **ChatEventEmitter**: Streams agent responses to renderer in real-time

### Frontend Architecture (`src/renderer/`)

- **React 19** with react-router for navigation
- **Arco Design** component library
- **UnoCSS** for utility-first styling
- **SWR** for data fetching and caching
- **Custom hooks** (`hooks/`) for IPC communication, chat state, theme management
- **Pages**: Dashboard, ChatRoom, Settings, AgentConfig, Memory, TaskLogs

## Key Configuration

### Environment Variables
All configuration is loaded in `src/main/index.ts`:
- `NEXORA_DB_PATH` - Database file path (default: userData/nexora.db)
- `NEXORA_ROUTER_PROVIDER` - Router LLM provider (default: codeplan)
- `NEXORA_ROUTER_API_KEYS` - Comma-separated API keys
- `NEXORA_ROUTER_BASE_URL` - Router API base URL
- `NEXORA_ROUTER_MODEL` - Router model name
- `NEXORA_EXECUTOR_PROVIDER` - Executor LLM provider (default: claude)
- `NEXORA_EXECUTOR_API_KEYS` - Comma-separated API keys
- `NEXORA_EXECUTOR_BASE_URL` - Executor API base URL (default: https://api.anthropic.com)
- `NEXORA_EXECUTOR_MODEL` - Executor model (default: claude-3-5-sonnet-20241022)
- `NEXORA_FEISHU_*` - Feishu/Lark channel configuration
- `NEXORA_WORKER_POOL_SIZE` - Number of worker threads (default: 3)

### Build Configuration
- `electron.vite.config.ts`: Main build config with custom plugin for worker bundle
- `tsconfig.json` / `tsconfig.node.json` / `tsconfig.web.json`: TypeScript configs for different environments
- `vitest.config.ts`: Test configuration with path aliases (@main, @shared)

## Important Implementation Notes

1. **Native Dependency**: better-sqlite3 requires native compilation. Always rebuild after npm install or before testing.

2. **Worker Isolation**: AgentWorkerEntry is bundled separately as standalone CJS to ensure zero dependency on main bundle. Tool execution happens in main thread, not workers.

3. **Workspace Isolation**: All data (conversations, memories, agent configs) is scoped to workspaces for multi-tenant support.

4. **Migration Safety**: Database migrations in `src/main/database/migrations.ts` use version tracking. Add new migrations sequentially.

5. **IPC Type Safety**: IPC channels defined in `src/shared/ipcChannels.ts`. Always update both bridge and preload when adding new IPC methods.

6. **Agent Registration**: New agents must be registered in bootstrap.ts coordinatorFactory. Builtin templates defined in `src/main/agent/templates/builtinTemplates.ts`.

7. **Tool Definition**: Tools must implement the Tool interface and be registered in ToolRegistry before being available to agents.

8. **Streaming Responses**: Chat responses stream via IPC events (IPC.EVENT_CHAT_MESSAGE_CHUNK). Use ChatEventEmitter for emitting updates.
