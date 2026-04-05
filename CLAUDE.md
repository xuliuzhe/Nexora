# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Communication Language

**IMPORTANT**: Always respond in Chinese (中文) when working in this repository.

## Project Overview

**Nexora (灵枢) v2** — 个人 AI 工作站 Web 服务。通过飞书对话驱动，具备能力沉淀机制（贵模型解决新问题 → 沉淀为工作流/脚本 → 便宜模型复用）。

Bun monorepo，三个包：`packages/server`（Hono）、`packages/web`（React 19 + Vite）、`packages/shared`（Zod schemas）。

纯文件存储，无数据库。JSONL 存对话/追踪/成本，Markdown 存记忆，YAML 存 Agent/工作流/工具定义。

## Development Commands

```bash
bun run dev          # 启动后端（Hono，端口 3000，--watch 热重载）
bun run dev:web      # 启动前端（Vite，端口 5173，proxy → 3000）
bun run test         # 运行所有测试（bun test）
bun run typecheck    # TypeScript 严格检查（三个 tsconfig）
bun run lint         # Biome lint + format 检查
bun run lint:fix     # 自动修复
bun run check        # 完整质量门禁：lint + typecheck + test
```

运行单个测试：
```bash
cd packages/server && bun test src/engine/query/queryEngine.test.ts
```

LLM 配置：`.nexora/settings.json`（从 `.nexora/settings.json.example` 复制）。环境变量 `NEXORA_CHEAP_*` / `NEXORA_EXPENSIVE_*` 优先级更高。未配置时服务自动降级为 echo 模式。

## Architecture

### 双执行路径

所有用户消息进入 Router Agent，分两条路径执行：

1. **QueryEngine（自由任务）**：LLM 驱动的工具循环。LLM 决定调什么工具 → 执行 → 结果回 LLM → 循环直到完成或达到 `maxToolRounds`（默认 20）。
2. **WorkflowExecutor（流程任务）**：确定性步骤序列（script/command/tool），按 YAML 定义执行。支持并发步骤（`concurrent: true`）和超时（`"120s"`/`"5m"`）。出错时可升级给 LLM 修复。

### Agent = QueryEngine + 工具集 + 记忆

Agent 通过 `agents/*.yaml` 数据驱动定义，没有继承体系。核心字段：`name`、`model`（cheap/expensive）、`tools`（名称数组）、`memoryScope`（global/project/own）、`autoUpgrade`。

AgentExecutor 负责执行：选模型 → 解析工具 → 加载记忆上下文 → 调 QueryEngine。`autoUpgrade=true` 时，cheap 模型失败（包含 "I cannot" 等关键词 / 工具连续失败 3 次 / token 耗尽无输出）自动升级到 expensive 模型重试。

### Agent 间调用

Agent 通过 **AgentTool** 调用其他 Agent，和调用 BashTool 一样——是 QueryEngine 工具循环的一部分。支持嵌套，`maxDepth` 限制递归深度（默认 5）。

### 文件存储层

所有持久化通过 `packages/server/src/storage/` 完成：
- `jsonl.ts`：`appendJsonl()`（带文件锁）+ `readJsonl()`
- `conversation.ts`：`ConversationStore` — 每个对话一个 `.jsonl` 文件，第一行 `_meta`，后续行为消息
- `paths.ts`：`getConversationsDir()` 等，读取 `NEXORA_DATA_DIR` 环境变量（默认 `./data`）。**注意**：路径函数是懒求值的（每次调用读 env），不是模块加载时缓存

### 三级记忆

`data/memory/` 下的 Markdown 文件，按作用域隔离（global/project/workflow）。每个作用域有 `MEMORY.md` 索引文件（始终注入 LLM 上下文，限 200 行）。记忆搜索是两阶段：扫描 frontmatter → LLM 选择相关文件。

### Bootstrap 初始化

`packages/server/src/bootstrap.ts` 是系统启动入口：加载配置 → 创建 LLM 客户端（cheap + expensive）→ 注册工具 → 加载 Agent YAML → 创建 AgentExecutor → 注册 AgentTool/WorkflowTool → 创建 CostTracker。

**路径解析**：bootstrap 用 `findDir()` 向上搜索父目录来找 `agents/`、`workflows/`、`.nexora/`，因为 `bun run --filter` 从子包目录执行。

### Route 工厂模式

路由用工厂函数 `createChatRoutes(deps?)` 支持依赖注入。有 deps 时用真实 LLM，无 deps 时降级为 echo（用于测试）。index.ts 中 `start()` 函数在 bootstrap 成功后创建带真实依赖的路由替换默认 echo 路由。

## Coding Standards

### Hard Limits（Biome 强制）

- 文件 ≤ 300 行，函数 ≤ 50 行，认知复杂度 ≤ 15，参数 ≤ 4 个
- `biome.json`：lineWidth 100，indentWidth 2，space 缩进

### Design Principles

- **单一职责**：`jsonl.ts` 只管 JSONL 读写，不混业务逻辑
- **开闭原则**：新工具用 `buildTool()` 注册，新 Agent 写 YAML，不改引擎代码
- **依赖反转**：QueryEngine 接收 `LLMClient` 接口，不绑定具体 Provider
- **组合优于继承**：Agent = QueryEngine + tools + memory，无 BaseAgent 继承链
- **YAGNI**：不为假设需求建抽象

### 添加新工具

1. 在 `packages/server/src/engine/tools/<name>/` 创建 `<name>Tool.ts`
2. 用 `buildTool({ name, description, inputSchema, call, ... })` 定义
3. 写测试 `<name>Tool.test.ts`（用 `mkdtemp` 临时目录隔离文件操作）
4. 在 `bootstrap.ts` 中 `toolRegistry.register(tool)`

### 添加新 Agent

创建 `agents/<name>.yaml`，包含 name/description/model/tools/memoryScope/systemPrompt。重启服务自动加载。

### 测试

- TDD：先写失败测试 → 实现 → 确认通过 → 提交
- 文件操作测试用 `mkdtemp` 临时目录，`afterAll` 清理
- 每个测试文件独立，不共享全局状态
- Mock LLM 客户端测试 QueryEngine/AgentExecutor，不需要真实 API

### 关键类型

```typescript
// 消息（shared/src/types.ts）
interface Message { role: "user"|"assistant"|"system"|"tool"; content: string; toolCallId?: string; toolCalls?: ToolCall[] }

// 工具结果（engine/tools/types.ts）
interface ToolResult { success: boolean; output: string; error?: string }

// Agent 配置（shared/src/schemas.ts → AgentConfigSchema）
interface AgentConfig { name; description; model: "cheap"|"expensive"; autoUpgrade; tools: string[]; memoryScope: "global"|"project"|"own"; systemPrompt; maxToolRounds; maxDepth }

// 查询结果（engine/query/types.ts）
interface QueryResult { content: string; messages: Message[]; toolResults: ToolResult[]; usage: { inputTokens; outputTokens } }
```

## Browser Testing

**不要使用 Playwright**。使用 Chrome DevTools Protocol (CDP) 直接连接浏览器进行截图和测试。

```bash
# 启动 Chrome（带远程调试端口）
chrome.exe --remote-debugging-port=9222 --headless --disable-gpu --window-size=1440,900

# 通过 CDP 截图
curl http://localhost:9222/json  # 获取 tab 列表
# 然后通过 WebSocket 发送 CDP 命令
```

优先用 bun 脚本直接调用 CDP WebSocket API，不依赖 Playwright。
