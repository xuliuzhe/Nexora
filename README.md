# Nexora 灵枢

> 个人 AI 工作站：越用越聪明、越用越便宜

Nexora 是一个个人 AI 工作站 Web 服务，通过飞书对话驱动，具备能力沉淀机制。

## 核心特性

- **双路径执行**：工作流引擎（确定性）+ QueryEngine（LLM 驱动自由探索）
- **智能分层**：便宜模型日常执行，贵模型处理新问题，自动升级
- **能力沉淀**：贵模型的解决方案自动提议沉淀为工作流/脚本，系统越用越便宜
- **三级记忆**：全局 / 项目 / 工作流隔离，两阶段 LLM 搜索
- **飞书集成**：通过 lark-cli 收发消息、管理日程/文档/任务
- **纯文件存储**：JSONL 对话、Markdown 记忆、YAML 配置，零数据库依赖

## 快速开始

```bash
# 安装依赖
bun install

# 配置 LLM
cp .nexora/settings.json.example .nexora/settings.json
# 编辑填入 API Key

# 启动后端
bun run dev

# 启动前端（另一个终端）
bun run dev:web
```

打开 http://localhost:5173 开始使用。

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
bun run dev          # 启动后端
bun run dev:web      # 启动前端
bun run test         # 运行测试
bun run typecheck    # 类型检查
bun run lint         # 代码检查
bun run check        # 完整质量门禁
```

## 文档

- [设计方案](docs/superpowers/specs/2026-04-03-nexora-v2-design.md)
- [实施计划](docs/superpowers/plans/2026-04-03-nexora-v2-implementation.md)
- [重写蓝图](docs/REWRITE_BLUEPRINT.md)
