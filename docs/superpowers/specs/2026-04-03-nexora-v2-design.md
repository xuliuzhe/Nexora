# Nexora v2 设计方案

> 个人 AI 工作站：越用越聪明、越用越便宜

---

## 〇、架构决策记录

| 决策 | 选择 | 理由 |
|------|------|------|
| 放弃 Electron | Web Server + SPA | 支持远程访问、Docker 部署、消除 native 依赖痛点 |
| 放弃三层 Agent 继承体系 | 数据驱动扁平 Agent + CCB AgentTool | CCB 的 AgentTool 按需嵌套更灵活，无需硬编码层级 |
| 放弃 IPC Bridge | REST API + WebSocket | Hono RPC 自动类型共享，消除 43 通道 + 20 桥文件 |
| 放弃 WorkerPool 多线程 | 主线程异步执行 | 序列化开销 > 并行收益，工具执行本身就回主线程 |
| 放弃 AgentBus 事件总线 | AgentTool 直接调用 + 轻量事件通知 | Agent 间主要是调用-返回模式；保留轻量 EventEmitter 用于监控和通知 |
| 运行时选择 Bun | Bun | CCB 原生 Bun，性能更好，内置 SQLite 支持 |
| 放弃数据库 | 纯文件持久化 | 参考 Claude Code：JSONL 对话、Markdown 记忆、YAML 配置。零依赖、人可读、Git 友好 |

> **注意**：v2 是**完整重写**，不是增量迁移。放弃 Electron 桌面架构，改为 Hono Web Server + React SPA 前端。

---

## 一、产品定位

Nexora v2 是一个**个人 AI 工作站**，通过飞书对话驱动，具备能力沉淀机制。

- **主入口**：飞书机器人（日常使用）
- **辅助入口**：Web 管理台（配置、调试、监控）+ Web Chat（测试）
- **核心理念**：贵模型解决新问题并沉淀为工作流/脚本，便宜模型和工作流引擎处理日常任务，系统越用越便宜
- **单用户**：不需要多用户、多租户、认证登录系统

---

## 二、核心执行模型

系统有两条执行路径，由 Router Agent 根据任务类型自动分派。

### 2.1 路径 A：工作流执行（确定性任务）

适用于运维、部署、备份、定时检查等流程类任务。

```
Router Agent 匹配到工作流
  ↓
WorkflowEngine 确定性执行
  ├─ Step 1: run script    ✅ → 下一步
  ├─ Step 2: run script    ✅ → 下一步
  ├─ Step 3: run script    ❌ 失败
  │     ↓
  │   便宜模型介入：分析错误，尝试修复
  │     ├─ 修好了 → 继续
  │     └─ 修不了 → 贵模型介入 → 修好后方案沉淀回脚本
  ├─ Step 4: run script    ✅
  └─ Done
```

**特点**：
- 步骤预定义，脚本自主运行，零 LLM 成本
- LLM 只在异常时介入（异常处理器角色）
- 每步可追踪，成本透明
- 支持步骤并发标记（可并行步骤同时执行）

### 2.2 路径 B：自由执行（创造性任务）

适用于写代码、分析问题、写文档等需要 LLM 动态判断的任务。

```
Router Agent 未匹配到工作流
  ↓
QueryEngine 驱动 LLM 自由探索
  LLM 决定下一步 → 调用工具 → 分析结果 → 再决定 → ...
  ↓
  如果任务复杂：
  LLM → 通过 AgentTool 派生子 Agent
    → 子 Agent A: 调研（搜索、读文件）
    → 子 Agent B: 实现（写代码、跑测试）
    → 结果汇总回主 Agent
```

**特点**：
- LLM 驱动，动态决定每一步做什么
- 复用 CCB 的 QueryEngine + AgentTool 模式
- 子 Agent 拥有独立 QueryEngine 实例、工具集、记忆
- 便宜模型先尝试，搞不定自动升级贵模型

### 2.3 三层成本模型

```
第 1 层：脚本/工具执行  → 零 LLM 成本
第 2 层：便宜模型执行    → 低成本（日常修复、简单任务）
第 3 层：贵模型执行      → 按需（新问题、复杂决策、写工作流）
```

---

## 三、能力沉淀机制

贵模型每次解决新问题后，系统自动提议将解决方案沉淀为可复用资产。

### 3.1 沉淀触发

- **自动提议 + 人工确认**：系统分析执行链路，发现可复用模式后提议沉淀
- 用户在飞书或 Web 管理台确认/修改后保存
- 拒绝的提议不再重复

### 3.2 沉淀产物

**工作流**（编排层）：
```yaml
name: "部署 nexora 到测试服"
trigger: "部署 nexora*测试*"
steps:
  - name: 检查环境
    script: check_env.sh
    concurrent: true
  - name: 检查磁盘
    script: check_disk.sh
    concurrent: true
  - name: 安装依赖
    script: install_deps.sh
  - name: 构建
    script: build.sh
  - name: 部署
    script: deploy.sh
  - name: 健康检查
    script: health_check.sh
on_error: escalate_to_llm
```

**脚本**（执行层）：
```bash
#!/bin/bash
# check_env.sh - 检查 node 版本
node_version=$(node -v)
if [[ "$node_version" < "v20" ]]; then
  echo "ERROR: Node >= 20 required, got $node_version"
  exit 1
fi
echo "OK: Node $node_version"
```

### 3.3 沉淀成长循环

```
贵模型解决新问题
  → 提议沉淀工作流 + 脚本
  → 用户确认
  → 下次类似任务由工作流执行
  → 如果某步失败，便宜模型尝试修复
  → 如果修不了，贵模型修复并更新脚本
  → 工作流越来越健壮
  → 贵模型调用频率递减
  → 系统越来越便宜
```

---

## 四、Agent 架构

### 4.1 核心原则

- **Agent = QueryEngine 实例 + 工具集 + 记忆**
- 所有 Agent 使用同一个 QueryEngine 引擎，区别仅在配置
- Agent 之间通过 **AgentTool** 调用（不需要事件总线）
- 不需要 BaseAgent/ManagerAgent/WorkerAgent 类继承体系

### 4.2 Agent 定义

Agent 通过数据配置定义，不硬编码：

```yaml
# agents/router.yaml
name: router
description: "接收用户消息，分派到合适的工作流或 Agent"
model: cheap  # 默认用便宜模型
tools:
  - WorkflowTool      # 触发工作流
  - AgentTool          # 派生子 Agent
memory_scope: global   # 加载全局记忆

# agents/code-assistant.yaml
name: code-assistant
description: "编写代码、分析问题、重构"
model: cheap  # 先用便宜，搞不定升级
auto_upgrade: true  # 便宜模型失败时自动升级贵模型
tools:
  - BashTool
  - FileReadTool
  - FileWriteTool
  - GrepTool
  - GlobTool
  - WebFetchTool
  - AgentTool
memory_scope: project  # 加载当前项目记忆

# agents/tool-manager.yaml
name: tool-manager
description: "探索、注册、管理 CLI 工具"
model: cheap
tools:
  - BashTool
  - FileReadTool
  - FileWriteTool
memory_scope: own  # 工具管理 Agent 自己的记忆
```

### 4.3 内置 Agent

| Agent | 职责 | 模型 | 工具 |
|-------|------|------|------|
| **Router** | 接收消息，分派任务 | 便宜 | WorkflowTool, AgentTool |
| **Code Assistant** | 写代码、分析、重构 | 便宜→贵（自动升级） | Bash, File*, Grep, Glob, WebFetch, AgentTool |
| **Tool Manager** | 探索和注册 CLI 工具 | 便宜 | Bash, FileRead, FileWrite |
| **Workflow Fixer** | 工作流步骤失败时介入修复 | 便宜→贵 | Bash, FileRead, FileWrite |

用户可以通过 YAML 配置自定义更多 Agent。

### 4.4 Agent 间调用

采用 CCB 的 AgentTool 模式——Agent 调用 Agent 就像调用工具一样：

```
Router Agent (query loop):
  LLM 分析用户消息
  → 决定调用 AgentTool(agent="code-assistant", task="给 nexora 加用户认证")
  → code-assistant 启动独立 QueryEngine
  → code-assistant 执行完毕，返回结果
  → Router 把结果转发给用户
```

复杂任务可以多层派生：

```
Router → AgentTool(code-assistant)
           → code-assistant 自己判断太复杂
           → AgentTool(sub-agent-research, task="调研 JWT vs Session")
           → AgentTool(sub-agent-implement, task="实现认证模块")
           → 汇总结果返回
```

---

## 五、工具系统

### 5.1 核心设计

- 复用 CCB 的 `buildTool()` 工厂模式
- 每个工具定义：name, description, inputSchema, call(), isConcurrencySafe()
- 工具分为**内置工具**和**动态 CLI 工具**

### 5.2 内置工具（从 CCB 移植）

| 工具 | 功能 | 并发安全 |
|------|------|---------|
| BashTool | 执行 Shell 命令 | 视命令而定 |
| FileReadTool | 读文件/图片/PDF | 是 |
| FileWriteTool | 创建/覆写文件 | 否 |
| FileEditTool | 字符串替换编辑 | 否 |
| GrepTool | 正则内容搜索 (ripgrep) | 是 |
| GlobTool | 文件模式匹配 | 是 |
| WebFetchTool | 抓取网页转 Markdown | 是 |
| AgentTool | 派生子 Agent | 是 |
| WorkflowTool | 触发工作流执行 | 否 |

### 5.3 动态 CLI 工具注册

通过 **Tool Manager Agent** 动态注册系统上的 CLI 工具：

```
用户："把 docker 加到工具里"
  ↓
Tool Manager Agent：
  1. docker --version          → 确认已安装
  2. docker --help             → 探索子命令
  3. 生成工具定义：
     ├─ docker-ps:     列出容器
     ├─ docker-logs:   查看容器日志
     ├─ docker-exec:   进入容器
     └─ docker-stop:   停止容器
  4. 保存到工具注册表
  5. 记忆："docker 已注册，版本 24.0，4 个子工具"
```

**CLI 工具定义格式**：
```yaml
name: docker-ps
description: "列出运行中的 Docker 容器"
command: "docker ps"
args_schema:
  format:
    type: string
    description: "输出格式"
    default: "table {{.Names}}\t{{.Status}}\t{{.Ports}}"
  all:
    type: boolean
    description: "显示所有容器（包括停止的）"
    default: false
concurrency_safe: true
```

注册后，任何 Agent 都可以在 query loop 里像使用内置工具一样调用这些 CLI 工具。

### 5.4 工具在工作流中的使用

工作流步骤可以直接调用已注册的工具（不经过 LLM）：

```yaml
steps:
  - name: 检查容器状态
    tool: docker-ps
    args: { all: true }
    expect: "nexora.*running"  # 期望输出匹配
```

---

## 六、记忆系统

### 6.1 三级记忆架构

```
┌─────────────────────────────────────┐
│  全局记忆                            │
│  用户通用偏好，始终加载               │
│  · 用中文回复                        │
│  · 偏好 pnpm                        │
│  · 常用服务器列表                    │
└──────────────┬──────────────────────┘
               │
┌──────────────┴──────────────────────┐
│  项目记忆（按项目隔离）               │
│  提到项目名时加载                     │
│  nexora/                             │
│    · Hono + Drizzle + SQLite         │
│    · 目录结构、编码约定               │
│  other-project/                      │
│    · Next.js + Prisma + PG           │
└──────────────┬──────────────────────┘
               │
┌──────────────┴──────────────────────┐
│  工作流/Agent 记忆（按实体隔离）      │
│  执行对应工作流或 Agent 时加载        │
│  nexora-deploy/                      │
│    · 服务器 IP、nginx 配置路径        │
│    · 上次构建失败原因                 │
│  tool-manager/                       │
│    · 已注册工具清单、使用经验         │
└─────────────────────────────────────┘
```

### 6.2 LLM 上下文注入

任何 Agent 执行时，加载的记忆 = **全局 + 当前项目 + 自身记忆**：

```
Code Assistant 处理 "nexora 项目加用户认证"：
  注入记忆 = 全局偏好 + nexora 项目记忆
  不会加载 other-project 的记忆
  不会加载部署工作流的记忆

WorkflowFixer 修复 "nexora-deploy" Step 3 失败：
  注入记忆 = 全局偏好 + nexora 项目记忆 + nexora-deploy 工作流记忆
```

### 6.3 记忆存储

- **全局记忆**：`data/memory/global/` 下的 Markdown 文件，手动管理
- **项目记忆**：`data/memory/projects/<name>/` 下的 Markdown 文件，LLM 自动提取 + 人工审核
- **工作流/Agent 记忆**：`data/memory/workflows/<name>/` 下的 Markdown 文件
- **会话上下文**：内存中保持，会话结束后由 LLM 提取关键信息写入记忆文件
- **搜索**：两阶段搜索（扫描 frontmatter → LLM 选择相关文件），替代 FTS5
- **索引**：每个作用域有 MEMORY.md 索引文件，始终注入 LLM 上下文（限 200 行）

### 6.4 记忆生命周期

```
新信息产生（对话、执行结果）
  ↓
LLM 判断：是否值得记忆？
  ├─ 不值得 → 丢弃
  └─ 值得 → 确定作用域（全局/项目/工作流）
      ↓
    检查同作用域是否有冲突旧记忆
      ├─ 有冲突 → 旧记忆标记为废弃，存新记忆
      └─ 无冲突 → 直接存储
```

---

## 七、工作流引擎

### 7.1 工作流定义格式

```yaml
id: nexora-deploy
name: "部署 nexora 到测试服"
project: nexora
triggers:
  - "部署 nexora*测试*"
  - "发布 nexora*test*"

steps:
  - name: 检查环境
    type: script
    script: workflows/nexora-deploy/check_env.sh
    concurrent: true

  - name: 检查磁盘
    type: script
    script: workflows/nexora-deploy/check_disk.sh
    concurrent: true

  - name: 安装依赖
    type: script
    script: workflows/nexora-deploy/install.sh
    timeout: 120s

  - name: 构建
    type: script
    script: workflows/nexora-deploy/build.sh
    timeout: 300s

  - name: 部署
    type: script
    script: workflows/nexora-deploy/deploy.sh

  - name: 健康检查
    type: tool
    tool: http-get
    args:
      url: "http://10.0.0.5:3000/health"
    expect:
      status: 200

on_step_error: escalate_to_llm
on_complete: notify_user
```

### 7.2 步骤类型

| 类型 | 说明 | LLM 参与 |
|------|------|---------|
| `script` | 执行脚本文件 | 无 |
| `tool` | 调用已注册工具 | 无 |
| `command` | 直接执行 Shell 命令 | 无 |
| `llm_decision` | 需要 LLM 判断（便宜模型） | 是 |

### 7.3 异常处理流程

```
步骤失败
  ↓
WorkflowEngine 创建 WorkflowFixer Agent
  注入：错误日志 + 步骤上下文 + 工作流记忆
  ↓
便宜模型分析错误，尝试修复
  ├─ 修好了 → 继续执行后续步骤
  │          → 把修复方案记入工作流记忆
  │          → 提议更新脚本（人工确认）
  └─ 修不了 → 升级贵模型
       ├─ 修好了 → 同上 + 沉淀
       └─ 需要人工 → 飞书通知用户
```

### 7.4 执行追踪

每次工作流执行生成完整的 Trace 记录：

```
Trace #127: "部署 nexora 到测试服"
  时间: 2026-04-03 14:30:00
  触发: 飞书消息
  状态: ✅ 成功
  总耗时: 52s
  总成本: $0.01

  Steps:
  ┌──────────────┬──────────┬──────────┬──────────┐
  │ 步骤          │ 状态     │ 耗时     │ 成本     │
  ├──────────────┼──────────┼──────────┼──────────┤
  │ 检查环境      │ ✅ 脚本  │ 2s       │ $0       │
  │ 检查磁盘      │ ✅ 脚本  │ 1s       │ $0       │
  │ 安装依赖      │ ✅ 脚本  │ 28s      │ $0       │
  │ 构建          │ ⚠️ 失败→修复│ 15s   │ $0.01    │
  │  └ 便宜模型修复│ ✅      │ 5s       │ $0.01    │
  │ 部署          │ ✅ 脚本  │ 8s       │ $0       │
  │ 健康检查      │ ✅ 工具  │ 3s       │ $0       │
  └──────────────┴──────────┴──────────┴──────────┘
```

---

## 八、技术架构

### 8.1 整体架构

```
┌──────────────────────────────────────────────┐
│  入口层                                       │
│  飞书 Bot         Web Chat（测试）             │
│  （lark-cli）      （调试用）                   │
└──────┬───────────────┬───────────────────────┘
       └───────┬───────┘
               ↓
┌──────────────────────────────────────────────┐
│  Web Server（Hono）                           │
│  REST API + WebSocket                         │
└──────────────────┬───────────────────────────┘
                   ↓
┌──────────────────────────────────────────────┐
│  引擎层（复用 CCB 核心）                       │
│                                                │
│  QueryEngine    — LLM 交互循环                 │
│  buildTool()    — 工具定义框架                 │
│  StreamingToolExecutor — 并发工具执行          │
│  AutoCompact    — 长对话上下文压缩             │
│  API Layer      — 多 Provider LLM 调用        │
└──────────────────┬───────────────────────────┘
                   ↓
┌──────────────────────────────────────────────┐
│  业务层（Nexora 特有）                         │
│                                                │
│  Agent 系统     — 数据驱动的 Agent 定义        │
│  WorkflowEngine — 确定性工作流执行             │
│  记忆系统       — 全局/项目/工作流 三级        │
│  沉淀系统       — 自动提议 + 人工确认          │
│  定时任务       — Cron 触发工作流              │
│  成本追踪       — Token 消耗统计               │
│  执行追踪       — Trace/Span 日志             │
└──────────────────┬───────────────────────────┘
                   ↓
┌──────────────────────────────────────────────┐
│  基础设施层                                    │
│                                                │
│  纯文件持久化（JSONL/Markdown/YAML）            │
│  lark-cli（飞书 CLI 工具）                      │
│  文件系统（工作流/脚本/记忆/对话全部文件存储）   │
└──────────────────────────────────────────────┘
```

### 8.2 技术选型

| 层面 | 选型 | 理由 |
|------|------|------|
| 运行时 | Bun（首选）/ Node.js（兼容） | CCB 原生 Bun，性能好 |
| Web 框架 | Hono | 轻量、类型安全、Bun/Node 双支持 |
| 实时通信 | WebSocket | 流式 LLM 响应 + 工作流进度 |
| 数据持久化 | 纯文件（JSONL/Markdown/YAML） | 参考 Claude Code，零依赖、人可读、Git 友好 |
| 前端构建 | Vite | 快速，生态成熟 |
| 前端 UI | Arco Design + React 19 | Nexora 已有积累 |
| 前端类型共享 | Hono RPC | 前后端零手动同步 |
| 飞书接入 | lark-cli (@larksuite/cli) | 官方 Agent-Native CLI，200+ 命令，无需 Webhook |
| 定时任务 | node-cron 或内置 | 触发工作流 |

### 8.3 Monorepo 结构

```
nexora/
├── packages/
│   ├── server/                  # 后端服务
│   │   ├── src/
│   │   │   ├── engine/          # CCB 核心引擎
│   │   │   │   ├── query/       #   QueryEngine
│   │   │   │   ├── tools/       #   Tool 框架 + 内置工具
│   │   │   │   ├── compact/     #   消息压缩
│   │   │   │   └── api/         #   多 Provider LLM
│   │   │   │
│   │   │   ├── agent/           # Agent 系统
│   │   │   │   ├── registry.ts  #   Agent 注册表
│   │   │   │   ├── agentTool.ts #   AgentTool 实现
│   │   │   │   └── definitions/ #   YAML Agent 定义
│   │   │   │
│   │   │   ├── workflow/        # 工作流引擎
│   │   │   │   ├── engine.ts    #   执行引擎
│   │   │   │   ├── parser.ts    #   YAML 解析
│   │   │   │   ├── fixer.ts     #   异常修复 Agent
│   │   │   │   └── settler.ts   #   沉淀提议器
│   │   │   │
│   │   │   ├── memory/          # 记忆系统
│   │   │   │   ├── scan.ts      #   扫描 frontmatter
│   │   │   │   ├── search.ts    #   两阶段 LLM 搜索
│   │   │   │   ├── writer.ts    #   写入记忆文件
│   │   │   │   └── scopes.ts    #   作用域管理
│   │   │   │
│   │   │   ├── trace/           # 执行追踪
│   │   │   ├── cost/            # 成本监控
│   │   │   ├── cron/            # 定时任务
│   │   │   ├── lark/            # 飞书集成（lark-cli）
│   │   │   │   ├── listener.ts  #   事件监听（event subscribe）
│   │   │   │   └── tools.ts     #   飞书工具注册
│   │   │   │
│   │   │   ├── routes/          # HTTP API
│   │   │   │   ├── chat.ts      #   聊天 API
│   │   │   │   ├── workflows.ts #   工作流管理
│   │   │   │   ├── agents.ts    #   Agent 管理
│   │   │   │   ├── memory.ts    #   记忆管理
│   │   │   │   ├── traces.ts    #   日志查看
│   │   │   │   ├── tools.ts     #   工具管理
│   │   │   │   ├── cost.ts      #   成本报表
│   │   │   │   └── ws.ts        #   WebSocket
│   │   │   │
│   │   │   ├── storage/         # 文件持久化层
│   │   │   │   ├── jsonl.ts     #   JSONL 读写（追加/流式读取）
│   │   │   │   ├── conversation.ts # 对话存储
│   │   │   │   ├── trace.ts     #   追踪日志存储
│   │   │   │   ├── cost.ts      #   成本记录存储
│   │   │   │   └── lock.ts      #   文件锁（并发安全）
│   │   │   │
│   │   │   └── index.ts         # 服务入口
│   │   │
│   │   └── package.json
│   │
│   ├── web/                     # 前端 SPA
│   │   ├── src/
│   │   │   ├── pages/
│   │   │   │   ├── chat/        #   测试聊天
│   │   │   │   ├── workflows/   #   工作流管理
│   │   │   │   ├── traces/      #   执行日志
│   │   │   │   ├── tools/       #   工具管理
│   │   │   │   ├── memory/      #   记忆管理
│   │   │   │   ├── cost/        #   成本报表
│   │   │   │   └── settings/    #   配置
│   │   │   ├── hooks/
│   │   │   ├── components/
│   │   │   └── main.tsx
│   │   └── package.json
│   │
│   └── shared/                  # 共享类型
│       ├── src/
│       │   ├── types.ts
│       │   └── schemas.ts       #   Zod Schema
│       └── package.json
│
├── workflows/                   # 工作流定义（文件系统）
│   └── nexora-deploy/
│       ├── workflow.yaml
│       ├── check_env.sh
│       ├── build.sh
│       └── deploy.sh
│
├── agents/                      # Agent 定义
│   ├── router.yaml
│   ├── code-assistant.yaml
│   └── tool-manager.yaml
│
├── tools/                       # 动态 CLI 工具定义
│   └── docker.yaml
│
├── data/                        # 运行时数据（纯文件持久化）
│   ├── conversations/           #   JSONL 对话记录
│   ├── memory/                  #   Markdown 记忆文件
│   │   ├── MEMORY.md           #   全局索引（始终注入 LLM）
│   │   ├── global/             #   全局记忆
│   │   ├── projects/           #   项目记忆（按项目隔离）
│   │   └── workflows/          #   工作流记忆（按工作流隔离）
│   ├── traces/                  #   JSONL 执行追踪
│   ├── cost/                    #   JSONL 成本记录（按月）
│   └── proposals/               #   YAML 沉淀提议
│
├── docker-compose.yml
├── Dockerfile
└── package.json
```

---

## 九、文件存储设计

不使用数据库，参考 Claude Code 的纯文件持久化模式。所有数据以 JSONL/Markdown/YAML 文件存储，人可读、可 Git 管理、零外部依赖。

### 9.1 存储格式

| 格式 | 用途 | 特点 |
|------|------|------|
| JSONL | 对话历史、执行追踪、成本记录 | 追加写入，无需重写整文件，流式读取 |
| Markdown + YAML frontmatter | 记忆文件 | 人可读可编辑，LLM 可直接处理 |
| YAML | Agent/工具/工作流定义、沉淀提议 | 结构化配置，易编辑 |
| JSON | 全局设置 | 标准配置格式 |

### 9.2 对话存储（JSONL）

每个对话一个文件，每行一条消息，追加写入：

```
data/conversations/<conversation-id>.jsonl
```

消息格式：
```jsonl
{"role":"user","content":"帮我部署 nexora","timestamp":"2026-04-03T14:30:00Z","project":"nexora"}
{"role":"assistant","content":"好的，我来检查环境...","timestamp":"2026-04-03T14:30:02Z","toolCalls":[{"id":"call-1","name":"BashTool","input":{"command":"node -v"}}]}
{"role":"tool","content":"v20.11.0","toolCallId":"call-1","timestamp":"2026-04-03T14:30:03Z"}
{"role":"assistant","content":"Node 版本 OK，开始部署...","timestamp":"2026-04-03T14:30:04Z"}
```

对话元数据（标题、渠道、项目）存储在文件头部第一行：
```jsonl
{"_meta":true,"id":"conv-abc123","title":"部署 nexora","channel":"web","project":"nexora","createdAt":"2026-04-03T14:30:00Z"}
```

### 9.3 记忆存储（Markdown）

参考 Claude Code 的 memdir 模式：

```
data/memory/
├── MEMORY.md                    # 全局索引（始终注入 LLM，限 200 行）
├── global/                      # 全局记忆
│   ├── preferences.md           #   用户偏好
│   └── servers.md               #   常用服务器列表
├── projects/                    # 项目记忆（按项目隔离）
│   ├── nexora/
│   │   ├── MEMORY.md           #   项目索引
│   │   ├── architecture.md      #   架构决策
│   │   └── conventions.md       #   编码约定
│   └── other-project/
│       └── MEMORY.md
└── workflows/                   # 工作流/Agent 记忆
    ├── nexora-deploy/
    │   └── experience.md        #   部署经验和踩坑记录
    └── tool-manager/
        └── tools.md             #   已注册工具清单和使用经验
```

单个记忆文件格式：
```markdown
---
name: 项目架构
description: Nexora v2 技术栈和关键决策
type: knowledge
updatedAt: 2026-04-03
---

- 技术栈：Bun + Hono + React 19
- 不使用数据库，纯文件持久化
- Agent 通过 YAML 定义，数据驱动
- 工作流通过 YAML + Shell 脚本定义
```

### 9.4 记忆搜索（两阶段）

参考 Claude Code 的 `findRelevantMemories` 模式：

```
阶段 1：扫描 frontmatter（快速，不读全文）
  扫描 data/memory/ 下所有 .md 文件
  只读每个文件的前 30 行（frontmatter）
  提取 name、description、type、mtime
  生成摘要清单

阶段 2：LLM 选择相关记忆（精准）
  把摘要清单 + 用户查询发给便宜模型
  LLM 返回相关文件列表
  只加载选中的文件全文注入上下文
```

### 9.5 执行追踪（JSONL）

```
data/traces/2026-04/
├── trace-001.jsonl              # 一次完整执行
└── trace-002.jsonl
```

Trace 文件格式：
```jsonl
{"_meta":true,"id":"trace-001","type":"workflow","workflowId":"nexora-deploy","status":"running","startedAt":"2026-04-03T14:30:00Z"}
{"spanId":"span-1","type":"script","name":"检查环境","status":"success","startedAt":"...","finishedAt":"...","cost":0}
{"spanId":"span-2","type":"script","name":"构建","status":"failed","error":"node version mismatch","startedAt":"..."}
{"spanId":"span-3","type":"llm_fix","name":"便宜模型修复","status":"success","tokens":150,"cost":0.01}
{"_done":true,"status":"success","finishedAt":"2026-04-03T14:30:52Z","totalCost":0.01}
```

### 9.6 成本记录（JSONL）

按月分文件，追加写入：

```
data/cost/2026-04.jsonl
```

```jsonl
{"date":"2026-04-03","model":"gpt-4o-mini","provider":"openai","inputTokens":500,"outputTokens":150,"cost":0.001,"source":"agent:router"}
{"date":"2026-04-03","model":"claude-sonnet-4-20250514","provider":"anthropic","inputTokens":2000,"outputTokens":800,"cost":0.012,"source":"agent:code-assistant"}
```

### 9.7 沉淀提议（YAML）

```
data/proposals/pending-001.yaml
```

```yaml
id: pending-001
type: workflow
status: pending
createdAt: 2026-04-03T15:00:00Z
sourceTraceId: trace-001
proposal:
  name: "部署 nexora 到测试服"
  steps:
    - name: 检查环境
      script: check_env.sh
    - name: 构建
      script: build.sh
    - name: 部署
      script: deploy.sh
  scripts:
    check_env.sh: |
      #!/bin/bash
      node -v | grep -q "v20" || exit 1
```

### 9.8 工具注册（YAML）

```
tools/docker.yaml
```

```yaml
name: docker-ps
description: "列出运行中的 Docker 容器"
command: "docker ps"
concurrencySafe: true
argsSchema:
  format:
    type: string
    description: "输出格式"
    default: "table {{.Names}}\t{{.Status}}"
  all:
    type: boolean
    description: "显示所有容器"
    default: false
```

### 9.9 全局设置（JSON）

```
.nexora/settings.json
```

```json
{
  "cheap": {
    "provider": "openai-compat",
    "apiKey": "sk-...",
    "baseUrl": "https://api.example.com/v1",
    "model": "gpt-4o-mini"
  },
  "expensive": {
    "provider": "anthropic",
    "apiKey": "sk-ant-...",
    "model": "claude-sonnet-4-20250514"
  },
  "server": {
    "port": 3000,
    "host": "localhost"
  },
  "lark": {
    "enabled": false
  }
}
```

### 9.10 文件锁

参考 Claude Code 的并发安全机制：
- JSONL 追加写入时使用文件锁（lockfile 模式）
- 锁超时 10 秒，3 次重试
- 防止多个 Agent 并发写同一文件时数据损坏

### 9.11 数据目录说明

| 目录 | 内容 | 备份建议 |
|------|------|---------|
| `agents/` | Agent YAML 定义 | 纳入 Git |
| `workflows/` | 工作流 YAML + 脚本 | 纳入 Git |
| `tools/` | CLI 工具 YAML 定义 | 纳入 Git |
| `data/memory/` | 记忆文件 | 纳入 Git（推荐） |
| `data/conversations/` | 对话历史 | 可选备份 |
| `data/traces/` | 执行追踪 | 可选备份，可定期清理 |
| `data/cost/` | 成本记录 | 可选备份 |
| `data/proposals/` | 沉淀提议 | 纳入 Git |
| `.nexora/settings.json` | 配置（含 API Key） | 不纳入 Git |

---

## 十、飞书集成（基于 lark-cli）

### 10.1 方案概述

使用飞书官方 CLI 工具 [lark-cli](https://github.com/larksuite/cli) 接入，而非传统的 Webhook Bot。

lark-cli 是飞书官方维护的 Agent-Native CLI 工具，支持 200+ 命令、20 个 AI Agent Skill，天然适合被 AI Agent 调用。

**优势**：
- 无需搭建 Webhook 服务器、无 3 秒超时限制
- 无需处理签名校验、消息格式解析
- CLI 命令即工具，直接注册到工具系统
- 覆盖飞书全域能力：消息、文档、日历、多维表格、邮件、审批等

### 10.2 安装与认证

```bash
# 安装
npm install -g @larksuite/cli
npx skills add larksuite/cli -y -g

# 配置应用凭证（一次性）
lark-cli config init --new

# 登录授权
lark-cli auth login --recommend
```

### 10.3 飞书作为工具集

飞书 CLI 注册为一组动态工具，任何 Agent 均可调用：

```
Tool Manager Agent 注册 lark-cli：

消息类：
  ├─ lark-im-send          发送消息
  ├─ lark-im-reply         回复消息
  ├─ lark-im-history       查看聊天记录
  ├─ lark-im-search        搜索消息
  └─ lark-im-download      下载文件/图片

文档类：
  ├─ lark-docs-create      创建文档
  ├─ lark-docs-read        读取文档
  └─ lark-sheets-write     写入表格

日程/任务类：
  ├─ lark-calendar-agenda  查看日程
  ├─ lark-task-create      创建任务
  └─ lark-task-list        查看任务列表

其他：
  ├─ lark-mail-send        发邮件
  ├─ lark-base-query       查询多维表格
  └─ lark-approval-approve 审批处理
```

### 10.4 消息监听

通过 lark-cli 的事件订阅能力（WebSocket）实时接收飞书消息：

```
lark-cli event subscribe（WebSocket 长连接）
  ↓
收到飞书消息
  ↓
解析消息内容 + 提取项目上下文
  ↓
转发给 Router Agent
  ↓
Router Agent 处理并决定执行路径
  ↓
执行结果通过 lark-cli im +messages-send 回复
```

### 10.5 工作流中的飞书能力

工作流步骤可以直接调用飞书工具：

```yaml
steps:
  - name: 执行部署
    script: deploy.sh
  - name: 通知结果
    tool: lark-im-send
    args:
      chat_id: "oc_xxx"
      text: "部署完成 ✅"
  - name: 更新任务状态
    tool: lark-task-complete
    args:
      task_id: "${task_id}"
```

### 10.6 飞书能力矩阵

lark-cli 覆盖 12 个业务域，在 Nexora 中的用途：

| 域 | 命令示例 | Nexora 用途 |
|---|---|---|
| 消息 | `im +messages-send` | 主交互入口，收发消息 |
| 文档 | `docs +create` | 生成报告、会议纪要 |
| 表格 | `sheets +write` | 写入数据分析结果 |
| 多维表格 | `base +records-create` | 结构化数据管理 |
| 日历 | `calendar +agenda` | 查看日程、创建提醒 |
| 任务 | `task +create` | 创建和跟踪待办 |
| 邮件 | `mail +send` | 自动发邮件 |
| 审批 | `approval +approve` | 自动处理审批 |
| 知识库 | `wiki +create` | 沉淀知识文档 |
| 通讯录 | `contact +search` | 查找人员信息 |
| 会议 | `vc +minutes` | 获取会议纪要 |
| 网盘 | `drive +upload` | 上传文件 |

---

## 十一、Web 管理台

### 11.1 页面清单

| 页面 | 功能 | 优先级 |
|------|------|--------|
| Chat | 测试聊天，调试 Agent | P0 |
| Workflows | 工作流列表、执行历史、编辑 | P0 |
| Traces | 执行日志（工作流 + 自由任务） | P0 |
| Tools | 已注册工具列表、手动添加 | P1 |
| Memory | 记忆管理（按作用域浏览、增删改） | P1 |
| Cost | 成本报表（日/周/月、按模型/来源） | P1 |
| Proposals | 沉淀提议审核 | P1 |
| Settings | 模型配置、飞书配置、全局偏好 | P0 |

### 11.2 实时通信

通过 WebSocket 实现：
- 自由任务：流式 LLM 输出 + 工具调用进度
- 工作流：步骤执行状态实时更新
- 通知：沉淀提议、异常告警

---

## 十二、定时任务

通过 Cron 表达式触发工作流：

```yaml
# cron/daily-check.yaml
cron: "0 9 * * *"           # 每天早上 9 点
workflow: server-health-check
notify: true                 # 完成后飞书通知

# cron/weekly-report.yaml
cron: "0 10 * * 1"           # 每周一上午 10 点
workflow: weekly-cost-report
notify: true
```

---

## 十三、与 CCB 的具体复用清单

从 claude-code-main 中移植的核心组件：

| CCB 组件 | 源路径 | 移植到 | 改造点 |
|---------|--------|--------|--------|
| Tool 接口 + buildTool() | `src/tools/Tool.ts` | `engine/tools/Tool.ts` | 去掉 Ink UI 渲染 |
| BashTool | `src/tools/BashTool/` | `engine/tools/BashTool/` | 去掉终端 UI，适配服务端 |
| FileReadTool | `src/tools/FileReadTool/` | `engine/tools/FileReadTool/` | 同上 |
| FileWriteTool | `src/tools/FileWriteTool/` | `engine/tools/FileWriteTool/` | 同上 |
| GrepTool | `src/tools/GrepTool/` | `engine/tools/GrepTool/` | 同上 |
| GlobTool | `src/tools/GlobTool/` | `engine/tools/GlobTool/` | 同上 |
| WebFetchTool | `src/tools/WebFetchTool/` | `engine/tools/WebFetchTool/` | 同上 |
| AgentTool 模式 | `src/tools/AgentTool/` | `agent/agentTool.ts` | 适配我们的 Agent 定义 |
| QueryEngine | `src/QueryEngine.ts` | `engine/query/QueryEngine.ts` | 去掉 Ink 依赖 |
| query loop | `src/query.ts` | `engine/query/query.ts` | 核心逻辑保留 |
| StreamingToolExecutor | `src/services/tools/` | `engine/tools/executor.ts` | 直接复用 |
| Auto-compact | `src/services/compact/` | `engine/compact/` | 直接复用 |
| API Layer | `src/services/api/claude.ts` | `engine/api/` | 保留多 Provider |
| 消息类型 | `src/types/message.ts` | `shared/types.ts` | 简化 |

**不移植的部分**：
- Ink/React 终端 UI（我们用 Web）
- Commander CLI 框架（我们不是 CLI）
- OAuth 认证（单用户不需要）
- 分析/遥测（不需要）
- Feature flags（不需要）
- 所有 ANT-ONLY 代码

**Nexora v1 不保留的部分**：
- @larksuiteoapi/node-sdk（改用 lark-cli）
- Webhook Bot 架构（改用 lark-cli event subscribe）
- ChannelManager / SessionManager（lark-cli 内置认证管理）
- better-sqlite3 / SQLite / Drizzle ORM（改用纯文件存储）
- 数据库迁移系统（不再需要）
- FTS5 全文搜索（改用两阶段 LLM 记忆搜索）

---

## 十四、非功能需求

| 需求 | 指标 |
|------|------|
| 飞书响应延迟 | 收到消息后首条回复 < 3s，最终结果视任务复杂度 |
| 工作流执行 | 步骤间延迟 < 100ms |
| 并发 | 支持同时执行多个工作流/Agent |
| 数据安全 | 所有数据本地存储，不上传第三方 |
| 可恢复性 | 工作流步骤失败可从失败点重试 |
| 可观测性 | 100% 执行步骤可追踪 |

---

## 十五、安全模型

### 15.1 飞书安全

- lark-cli 自带安全机制：输入注入防护、终端输出清理、OS 原生 Keychain 存储凭证
- 飞书权限通过 OAuth scope 精细控制，按需授权
- 建议将飞书 Bot 作为私人对话助手，不要加入群聊，防止他人滥用权限

### 15.2 工具执行权限

工具按危险等级分类：

| 等级 | 工具类型 | 策略 |
|------|---------|------|
| 安全 | 读文件、搜索、查询 | 自动执行 |
| 普通 | 写文件、API 调用 | 自动执行，记录日志 |
| 危险 | 删除文件、rm、docker rm、系统命令 | 需要确认（飞书卡片确认 / Web 确认） |

工作流内的步骤默认信任（用户已审核工作流），自由任务中的危险操作需确认。

### 15.3 脚本沙箱

- 工作流脚本限制在 `workflows/` 目录下，禁止路径穿越
- 动态 CLI 工具的命令执行限制在配置的工作目录内
- 可选：通过 Docker 容器隔离执行环境

### 15.4 Web 管理台访问控制

- 默认绑定 `localhost`，仅本机访问
- 如需远程访问，通过配置启用 Token 认证
- 关键操作（删除工作流、清除记忆）需二次确认

---

## 十六、消息监听架构

lark-cli 的 `event subscribe` 使用 WebSocket 长连接接收飞书事件，无需 Webhook 服务器：

```
Server 启动时：
  启动 lark-cli event subscribe 子进程（WebSocket 长连接）
  ↓
收到飞书消息事件
  ↓
解析为标准消息格式
  ├─ sender: 发送者信息
  ├─ chat_id: 会话 ID
  ├─ content: 消息内容
  └─ message_id: 消息 ID（用于回复）
  ↓
转发给 Router Agent 处理
  ↓
执行结果通过 lark-cli im +messages-reply 回复

长任务处理：
  ├─ 先回复"正在处理..."
  ├─ 执行过程中可通过 lark-cli 更新消息
  └─ 完成后回复最终结果
```

**优势**：
- 无 3 秒超时限制（不是 Webhook 回调，是主动发消息）
- 无需签名校验（CLI 本地认证，不暴露端口）
- 断线自动重连（lark-cli 内置）

---

## 十七、容错与恢复

### 17.1 LLM API 故障

- **重试策略**：指数退避，最多 3 次（2s → 4s → 8s）
- **Provider 降级**：主 Provider 不可用时切换备用（如 Anthropic → OpenAI 兼容）
- **离线工作流**：纯脚本步骤不依赖 LLM，API 不可用时仍可执行

### 17.2 工作流崩溃恢复

- 每个步骤开始前记录状态到 Trace JSONL 文件（`data/traces/`）
- Server 重启后检查未完成的 Trace 文件（无 `_done` 行的），从失败步骤恢复执行
- 支持手动从指定步骤重跑

### 17.3 Agent 递归深度限制

- AgentTool 嵌套调用最大深度：**5 层**
- 超过深度限制时返回错误，由上层 Agent 处理
- 每次 Agent 调用记录到 Trace/Span，可追踪完整调用链

### 17.4 数据备份

- `data/` 目录建议定期备份或纳入 Git
- `data/memory/` 和 `data/proposals/` 强烈建议纳入 Git 版本控制
- 工作流和脚本目录（`workflows/`、`agents/`）纳入 Git
- `.nexora/settings.json` 含 API Key，不纳入 Git

---

## 十八、模型自动升级策略

Agent 配置中 `auto_upgrade: true` 的触发条件：

| 触发条件 | 说明 |
|---------|------|
| LLM 显式声明无法完成 | 便宜模型回复 "I cannot" / "超出能力范围" 等 |
| 工具调用连续失败 3 次 | 同一任务内连续 3 次工具调用返回错误 |
| 输出质量自评低 | LLM 对自己输出的 confidence 低于阈值（通过 prompt 引导自评） |
| Token 消耗超预算未完成 | 便宜模型消耗超过阈值但任务仍未完成 |

**升级流程**：
- 便宜模型的完整上下文（消息历史 + 工具结果）传递给贵模型
- 贵模型从当前状态继续，不需要从头开始
- 如果贵模型也失败，通知用户（飞书 / Web）

---

## 十九、WebSocket 通信协议

### 19.1 消息格式

```typescript
interface WSMessage {
  type: 'llm_chunk' | 'tool_start' | 'tool_progress' | 'tool_result'
      | 'agent_event' | 'workflow_step' | 'done' | 'error'
  taskId: string           // 任务标识，区分并发任务
  timestamp: number
  data: unknown            // 根据 type 不同结构不同
}
```

### 19.2 连接管理

- 单一 WebSocket 连接，通过 `taskId` 区分不同并发任务的消息
- 心跳：每 30s ping/pong
- 断线自动重连（指数退避，最多 5 次）
- Web 管理台 Token 认证后建立 WS 连接

---

## 二十、CCB 移植分阶段计划

CCB 组件依赖深度不同，分阶段移植降低风险：

### Phase 1：最小可用引擎

| 组件 | 改造难度 | 说明 |
|------|---------|------|
| Tool 接口 + buildTool() | 低 | 纯类型定义，去掉 UI 渲染即可 |
| BashTool | 中 | 去掉终端 UI，去掉 CanUseToolFn（改为配置化权限） |
| FileReadTool | 低 | 纯逻辑，少量 UI 依赖 |
| FileWriteTool | 低 | 同上 |
| GrepTool / GlobTool | 低 | ripgrep 封装，基本独立 |
| 最小 QueryEngine | 高 | **不直接移植**，参考 CCB 实现自己写最小版本，只保留：消息管理 + LLM 调用 + 工具循环 |
| API Layer | 中 | 保留 Anthropic + OpenAI 两个 Provider，去掉 Bedrock/Vertex/Azure |

### Phase 2：增强能力

| 组件 | 说明 |
|------|------|
| AgentTool | 适配我们的 YAML Agent 定义 |
| StreamingToolExecutor | 需要替换 CanUseToolFn 为配置化权限 |
| WebFetchTool | 基本独立，直接移植 |
| Auto-compact（简化版） | 只移植 autoCompact 核心逻辑，跳过 microCompact/snipCompact |

### Phase 3：按需扩展

| 组件 | 说明 |
|------|------|
| 完整 compact 策略 | 按实际长对话需求逐步引入 |
| 更多 Provider | Bedrock/Vertex 按需添加 |
| MCP 协议 | 如果需要外部工具扩展 |

---

*文档创建：2026-04-03*
*最后更新：2026-04-03*
*状态：待用户审核*
