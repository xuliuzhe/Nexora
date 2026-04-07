# Nexora 灵枢

> 个人 AI 工作站：越用越聪明、越用越便宜

Nexora 是一个**能力沉淀型 AI 工作站**，通过对话驱动完成各类任务，并将贵模型解决的新问题自动沉淀为工作流/脚本，让系统越用越便宜、越用越智能。

**版本**: v0.2.0 (v3 架构 - Channel + Agent 系统)

## 为什么选择 Nexora？

- 🧠 **智能成本优化**: 日常任务用便宜模型，复杂问题自动升级贵模型，失败自动降级
- 📦 **能力沉淀机制**: 贵模型的解决方案可沉淀为确定性工作流，后续使用成本趋近于零
- 💾 **零数据库依赖**: 纯文件存储，JSONL + Markdown + YAML，方便备份和版本管理
- 🎯 **多 Agent 协作**: 数据驱动的 Agent 定义，支持 Agent 间调用和嵌套执行
- 🔍 **完整追踪**: 记录每次对话的 token 消耗、工具调用、成本分析

## 核心架构

### 双执行路径

所有用户消息经 Router Agent 分发后,通过两条路径执行:

1. **QueryEngine (自由任务)**: LLM 驱动的工具循环,适合探索性任务
   - LLM 决定调用什么工具 → 执行 → 结果回 LLM → 循环直到完成
   - 支持最多 20 轮工具调用 (可配置)
   - 自动失败检测和模型升级

2. **WorkflowExecutor (流程任务)**: 确定性步骤序列,适合重复性任务
   - 按 YAML 定义执行 script/command/tool
   - 支持并发步骤和超时控制
   - 出错时可升级给 LLM 修复

### Agent 系统

Agent 通过 `agents/*.yaml` 数据驱动定义,核心字段:

```yaml
name: programmer
description: 擅长编写代码的程序员
model: cheap                    # cheap | expensive
autoUpgrade: true              # 失败时自动升级到贵模型
tools: [bash, file_read, file_write]
memoryScope: project           # global | project | own
systemPrompt: "你是一个..."
maxToolRounds: 20              # 工具调用轮数限制
```

Agent 间通过 **AgentTool** 互相调用,支持嵌套 (最大深度 5)。

### 三级记忆

记忆存储在 `data/memory/` 下,按作用域隔离:

- **global**: 全局通用知识,所有 Agent 可见
- **project**: 项目级记忆,当前项目 Agent 可见
- **own**: Agent 私有记忆,仅自己可见

每个作用域有 `MEMORY.md` 索引文件 (始终注入上下文,限 200 行)。

### 文件存储

- **对话**: `data/conversations/v3/*.jsonl` (每个对话一个文件)
- **记忆**: `data/memory/**/*.md` (Markdown 文件)
- **配置**: `agents/*.yaml`, `workflows/*.yaml`
- **追踪**: `data/traces/*.jsonl` (执行日志)
- **成本**: `data/costs/*.jsonl` (token 消耗)

## 快速开始

### 前置要求

- [Bun](https://bun.sh) >= 1.0 (推荐使用最新版)
- Node.js >= 18 (用于部分工具链)

### 安装

```bash
# 1. 克隆仓库
git clone https://github.wdf.sap.corp/ShanghaiMatrix/Nexora.git
cd Nexora

# 2. 安装 Bun (如果还未安装)
curl -fsSL https://bun.sh/install | bash

# 3. 安装依赖
bun install

# 4. 配置 LLM
cp .nexora/settings.json.example .nexora/settings.json
# 编辑 .nexora/settings.json 填入你的 API Key
```

### 配置说明

编辑 `.nexora/settings.json`:

```json
{
  "llm": {
    "cheap": {
      "provider": "anthropic",
      "model": "claude-haiku-4-5",
      "apiKey": "your-api-key-here",
      "baseURL": "https://api.anthropic.com"
    },
    "expensive": {
      "provider": "anthropic",
      "model": "claude-sonnet-4-5",
      "apiKey": "your-api-key-here",
      "baseURL": "https://api.anthropic.com"
    }
  }
}
```

**提示**: 也可以通过环境变量配置 (优先级更高):
- `NEXORA_CHEAP_*` / `NEXORA_EXPENSIVE_*` (例如 `NEXORA_CHEAP_API_KEY`)

### 启动服务

```bash
# 启动后端 (端口 3000)
bun run dev

# 启动前端 (端口 5173，新开终端)
bun run dev:web
```

打开浏览器访问 http://localhost:5173 开始使用。

## 技术栈

| 层面 | 技术 |
|------|------|
| 运行时 | Bun |
| Web 框架 | Hono |
| 前端 | React 19 + Vite |
| LLM | Anthropic Claude / OpenAI 兼容 |
| 存储 | 纯文件（JSONL / Markdown / YAML） |
| 飞书 | lark-cli |
| 代码质量 | Biome + TypeScript strict |

## 项目结构

```
packages/
├── server/src/          # 后端服务
│   ├── engine/          #   QueryEngine + Tool 系统 + LLM API
│   ├── agent/           #   Agent 注册表 + YAML 加载
│   ├── workflow/        #   工作流引擎
│   ├── memory/          #   三级记忆系统
│   ├── storage/         #   JSONL 文件存储
│   ├── lark/            #   飞书集成
│   ├── settlement/      #   沉淀提议
│   ├── cron/            #   定时任务
│   ├── cost/            #   成本追踪
│   ├── trace/           #   执行追踪
│   ├── services/        #   AgentExecutor + ChatService
│   └── routes/          #   HTTP API
├── web/src/             # 前端 SPA
│   └── pages/           #   Chat, Workflows, Traces, Settings, Cost, Proposals
└── shared/src/          # 共享类型 + Zod Schema

agents/                  # Agent YAML 定义
workflows/               # 工作流 YAML + 脚本
data/                    # 运行时数据（记忆、对话、追踪）
```

## 开发命令

```bash
# 开发
bun run dev          # 启动后端 (Hono, 端口 3000, --watch 热重载)
bun run dev:web      # 启动前端 (Vite, 端口 5173, proxy → 3000)

# 测试
bun run test         # 运行所有测试
cd packages/server && bun test src/path/to/file.test.ts  # 运行单个测试

# 质量检查
bun run typecheck    # TypeScript 严格检查
bun run lint         # Biome lint + format 检查
bun run lint:fix     # 自动修复
bun run check        # 完整质量门禁: lint + typecheck + test

# 构建
bun run build        # 构建所有包
```

## 添加新功能

### 添加新工具

1. 在 `packages/server/src/engine/tools/<name>/` 创建 `<name>Tool.ts`
2. 使用 `buildTool()` 定义:
   ```typescript
   export const myTool = buildTool({
     name: "my_tool",
     description: "工具描述",
     inputSchema: z.object({ /* ... */ }),
     async call(input) { /* ... */ }
   });
   ```
3. 在 `bootstrap.ts` 中注册: `toolRegistry.register(myTool)`
4. 编写测试 `<name>Tool.test.ts`

### 添加新 Agent

创建 `agents/<name>.yaml`:

```yaml
name: my_agent
description: Agent 描述
model: cheap
autoUpgrade: true
tools: [bash, file_read, agent_call]
memoryScope: project
systemPrompt: |
  你是一个...
maxToolRounds: 20
maxDepth: 5
```

重启服务自动加载。

### 添加新工作流

创建 `workflows/<name>.yaml`:

```yaml
name: my_workflow
description: 工作流描述
steps:
  - type: script
    script: echo "Hello"
  - type: tool
    tool: bash
    input: { command: "ls -la" }
```

## 文档

- [CLAUDE.md](CLAUDE.md) - Claude Code 协作指南
- [设计方案](docs/superpowers/specs/2026-04-03-nexora-v2-design.md)
- [实施计划](docs/superpowers/plans/2026-04-03-nexora-v2-implementation.md)
- [重写蓝图](docs/REWRITE_BLUEPRINT.md)

## 编码规范

### 硬性限制 (Biome 强制)

- 文件 ≤ 300 行,函数 ≤ 50 行
- 认知复杂度 ≤ 15,参数 ≤ 4 个
- 行宽 100,缩进 2 空格

### 设计原则

- **单一职责**: 一个模块只做一件事
- **开闭原则**: 扩展开放,修改关闭 (新工具/Agent 不改引擎)
- **依赖反转**: 依赖抽象接口,不绑定具体实现
- **组合优于继承**: Agent = QueryEngine + tools + memory
- **YAGNI**: 不为假设需求建抽象

### 测试

- **TDD**: 先写失败测试 → 实现 → 确认通过 → 提交
- 文件操作测试用 `mkdtemp` 临时目录,`afterAll` 清理
- Mock LLM 客户端测试引擎,不依赖真实 API

## 常见问题

### Q: 如何切换模型?

A: 编辑 `.nexora/settings.json` 修改 `model` 字段,或设置环境变量 `NEXORA_CHEAP_MODEL`

### Q: 如何查看成本?

A: 前端访问 `/cost` 页面,或查看 `data/costs/*.jsonl` 文件

### Q: 如何备份数据?

A: 直接复制 `data/` 目录即可,包含所有对话/记忆/追踪

### Q: 支持哪些 LLM?

A: 支持 Anthropic Claude 和 OpenAI 兼容 API (通过配置 `provider` 和 `baseURL`)

## 贡献

欢迎提交 Issue 和 Pull Request!

开发前请先运行 `bun run check` 确保代码质量。

## 许可

MIT License

## 联系方式

- **项目仓库**: https://github.wdf.sap.corp/ShanghaiMatrix/Nexora
- **问题反馈**: https://github.wdf.sap.corp/ShanghaiMatrix/Nexora/issues
