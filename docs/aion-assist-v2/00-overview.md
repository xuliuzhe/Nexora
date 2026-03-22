# 灵枢 (Nexora) — 多 Agent 协作 AI 助手平台 实施计划（修订版）

> **For agentic workers:** REQUIRED: Use superpowers:subagent-driven-development (if subagents available) or superpowers:executing-plans to implement this plan. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 基于 AionUi 技术栈打造「灵枢 Nexora」— 一个多用户、多 Agent 协作的 AI 助手桌面平台，部署在 Mac Mini 上，用户通过飞书接入。

**Architecture:** Electron 桌面应用作为管理中心。采用 MVP-first 策略：先跑通单 Agent 全链路（飞书消息 → Coordinator → 单 Agent 执行 → 回复），再迭代多 Agent 协作。采用**混合执行策略**：轻活（纯 LLM 对话）走主线程 + ConcurrencyLimiter，重活（代码执行、大文件处理、CLI 调用）走 Worker Thread 隔离。Coordinator 内置意图分类器（Intent Classifier）实现快速通道，简单问题直接回复不走任务拆分。

**Tech Stack:** Electron 37 + React 19 + TypeScript 5.8 + SQLite (better-sqlite3, FTS5) + Express 5 + SWR + Arco Design + UnoCSS + @larksuiteoapi/node-sdk + Anthropic SDK + OpenAI SDK

---

## 修订说明（整合 4 位专家评审）

### 架构师反馈 ✅ 已整合
- ~~全量 Worker Threads~~ → **混合执行策略**（轻活主线程 ConcurrencyLimiter，重活 Worker Thread）
- 新增 **IntentClassifier** 快速通道（简单问答绕过 TaskDispatcher）
- AgentBus 加 **listener 自动清理**，防止内存泄漏
- 记忆检索用 **SQLite FTS5** 替代手动关键词匹配
- 新增 **任务取消机制**（AbortController）
- 新增 **成本追踪**（token 用量记录到 task_logs）
- 新增 **优雅关闭**（SIGTERM → 等待活跃任务 → 关闭 DB/Channel）
- 新增 **结构化日志**（pino）
- 新增 **健康检查** IPC

### 产品经理反馈 ✅ 已整合
- 重构为 **MVP 优先**：Phase 1-5 跑通单 Agent 全链路（~10 天）
- 多 Agent 协作推到 **Phase 6 迭代**
- 飞书体验 Day 1 必须有：**进度卡片、slash 命令、超时处理**
- 路由用便宜模型（CodePlan），执行用强模型（Claude）→ **成本控制**
- 新增 **Agent 模板** 系统

### OpenClaw 调研反馈 ✅ 已整合
- CodingAgent 支持 **OpenClaw 作为可选后端**
- 借鉴 OpenClaw 的 **流式回退模式**（stream 失败 → 降级非流式）
- 借鉴 OpenClaw 的 **审批机制**（危险操作需确认）

### 设计师反馈 ✅ 已整合
- 记忆页**合并到用户详情**（不再独立页面）
- 新增 **通知系统**（铃铛 + 系统通知）
- 所有页面加 **空状态 / 加载态 / 错误态**
- 新增 **Onboarding 引导流程**
- ~~3 秒轮询~~ → **IPC 事件推送 + SWR**
- ~~emoji 图标~~ → **Arco Icon 图标库**（@arco-design/web-react/icon）
- 调试页新增 **执行时间线**（甘特图样式）

---

## 阶段总览

```
MVP（Phase 1-5，~10天）:
  Phase 1: 项目脚手架 + 数据库（含 FTS5）
  Phase 2: LLM 客户端层（Claude 网关 + CodePlan + 成本追踪）
  Phase 3: Agent MVP（单 Agent 直连，IntentClassifier 快速通道）
  Phase 4: 记忆系统（FTS5 全文检索 + LLM 总结）
  Phase 5: Channel 飞书接入（进度卡片 + slash 命令 + 超时处理）

迭代 1（Phase 6-7，~7天）:
  Phase 6: 多 Agent 协作 + Worker 线程池（混合执行：轻活主线程 / 重活 Worker）
  Phase 7: IPC + Dashboard UI（SWR + 事件推送 + 完整管理界面）

迭代 2（Phase 8，~3天）:
  Phase 8: 部署 + 启动编排 + 健康检查 + 优雅关闭
```

---

## 文件结构总览

```
nexora/
├── package.json
├── electron.vite.config.ts
├── tsconfig.json
├── vitest.config.ts
├── uno.config.ts
│
├── src/
│   ├── index.ts                          # Electron 主入口
│   ├── preload.ts                        # Preload IPC 桥接
│   │
│   ├── main/                             # 主进程
│   │   ├── index.ts                      # 主进程初始化
│   │   ├── bootstrap.ts                  # 启动流程编排
│   │   ├── shutdown.ts                   # 优雅关闭
│   │   ├── tray.ts                       # 系统托盘
│   │   ├── logger.ts                     # 结构化日志（pino）
│   │   │
│   │   ├── database/                     # 数据库层
│   │   │   ├── connection.ts             # SQLite 连接(WAL + FTS5)
│   │   │   ├── schema.ts                 # 表结构定义（含 FTS5 虚拟表）
│   │   │   ├── migrations.ts             # 迁移脚本
│   │   │   ├── repositories/
│   │   │   │   ├── userRepo.ts           # 用户 CRUD
│   │   │   │   ├── userChannelRepo.ts    # 用户渠道绑定 CRUD
│   │   │   │   ├── conversationRepo.ts   # 对话 CRUD
│   │   │   │   ├── messageRepo.ts        # 消息 CRUD
│   │   │   │   ├── memoryRepo.ts         # 记忆 CRUD + FTS5 搜索
│   │   │   │   ├── agentConfigRepo.ts    # Agent 配置 CRUD
│   │   │   │   └── taskLogRepo.ts        # 任务日志 CRUD
│   │   │   └── index.ts                  # 统一导出
│   │   │
│   │   ├── llm/                          # LLM 客户端层
│   │   │   ├── types.ts                  # 统一请求/响应类型（含 token 用量）
│   │   │   ├── ClientFactory.ts          # 客户端工厂
│   │   │   ├── RotatingClient.ts         # 多 Key 轮转 + 重试 + 流式回退
│   │   │   ├── ClaudeClient.ts           # Claude (网关代理)
│   │   │   ├── CodePlanClient.ts         # 阿里 Code Plan
│   │   │   ├── CostTracker.ts            # Token 用量追踪
│   │   │   └── index.ts
│   │   │
│   │   ├── agent/                        # Agent 系统
│   │   │   ├── types.ts                  # Agent 类型定义
│   │   │   ├── IntentClassifier.ts       # 意图分类器（快速通道）
│   │   │   ├── CoordinatorAgent.ts       # 调度 Agent (每用户一个)
│   │   │   ├── SubAgent.ts              # 子 Agent 基类
│   │   │   ├── AgentRegistry.ts         # Agent 注册表(预设+自定义+模板)
│   │   │   ├── AgentBus.ts             # Agent 间通信总线（含 listener 清理）
│   │   │   ├── TaskDispatcher.ts        # LLM 驱动任务拆分（Phase 6）
│   │   │   ├── TaskCollector.ts         # 结果收集与汇总（Phase 6）
│   │   │   ├── ConcurrencyLimiter.ts    # 主线程并发控制（轻活）
│   │   │   ├── builtin/                 # 预设子 Agent
│   │   │   │   ├── CodingAgent.ts       # 编码 Agent（支持 OpenClaw 后端）
│   │   │   │   ├── ResearchAgent.ts     # 调研 Agent
│   │   │   │   ├── FileAgent.ts         # 文件操作 Agent
│   │   │   │   └── SummaryAgent.ts      # 总结 Agent
│   │   │   ├── templates/               # Agent 模板
│   │   │   │   └── builtinTemplates.ts  # 预设模板定义
│   │   │   └── index.ts
│   │   │
│   │   ├── worker/                       # Worker 线程管理（重活）
│   │   │   ├── WorkerProtocol.ts        # 主线程 ↔ Worker 通信协议
│   │   │   ├── WorkerPool.ts            # Worker 线程池
│   │   │   ├── AgentWorkerEntry.ts      # Worker 线程入口（在 Worker 内执行 Agent）
│   │   │   └── index.ts
│   │   │
│   │   ├── memory/                       # 记忆系统
│   │   │   ├── types.ts                  # 记忆类型定义
│   │   │   ├── ShortTermMemory.ts       # 短期记忆(滑动窗口)
│   │   │   ├── LongTermMemory.ts        # 长期记忆(FTS5 全文检索)
│   │   │   ├── MemorySummarizer.ts      # LLM 驱动总结/压缩
│   │   │   ├── MemoryRetriever.ts       # 统一检索入口
│   │   │   └── index.ts
│   │   │
│   │   ├── channel/                      # 渠道插件架构
│   │   │   ├── types.ts                 # ChannelPlugin 接口 + 消息类型
│   │   │   ├── ChannelManager.ts        # 路由 + 消息处理流水线
│   │   │   ├── SessionManager.ts        # 会话管理
│   │   │   ├── dedup.ts                 # 消息去重(TTL)
│   │   │   ├── plugins/
│   │   │   │   └── feishu/              # 飞书插件
│   │   │   │       ├── FeishuPlugin.ts  # ChannelPlugin 实现
│   │   │   │       ├── FeishuCardBuilder.ts  # 进度卡片 / 结果卡片
│   │   │   │       ├── FeishuSlashHandler.ts # /help /status /cancel 等
│   │   │   │       └── index.ts
│   │   │   └── index.ts
│   │   │
│   │   ├── auth/                         # 认证
│   │   │   ├── tokenAuth.ts
│   │   │   └── index.ts
│   │   │
│   │   ├── bridge/                       # IPC 桥接层
│   │   │   ├── types.ts                  # IPC API 定义
│   │   │   ├── dashboardBridge.ts
│   │   │   ├── userBridge.ts
│   │   │   ├── agentBridge.ts
│   │   │   ├── conversationBridge.ts
│   │   │   ├── memoryBridge.ts
│   │   │   ├── logBridge.ts
│   │   │   ├── settingsBridge.ts
│   │   │   ├── channelBridge.ts
│   │   │   ├── eventEmitter.ts          # 主进程 → 渲染进程事件推送
│   │   │   └── index.ts
│   │   │
│   │   └── server/                       # HTTP 服务(预留 WebUI)
│   │       ├── index.ts
│   │       └── healthCheck.ts           # 健康检查端点
│   │
│   ├── renderer/                         # 渲染进程(Dashboard UI)
│   │   ├── index.html
│   │   ├── main.tsx
│   │   ├── router.tsx
│   │   ├── layout.tsx
│   │   ├── sider.tsx
│   │   │
│   │   ├── pages/
│   │   │   ├── dashboard/              # 总览
│   │   │   │   └── DashboardPage.tsx
│   │   │   ├── users/                  # 用户管理（含记忆 Tab）
│   │   │   │   ├── UsersPage.tsx
│   │   │   │   └── UserDetailPage.tsx  # 用户详情 + 记忆 + 渠道绑定
│   │   │   ├── agents/                 # Agent 配置
│   │   │   │   ├── AgentListPage.tsx
│   │   │   │   └── AgentConfigPage.tsx
│   │   │   ├── conversations/          # 对话监控
│   │   │   │   └── ConversationsPage.tsx
│   │   │   ├── logs/                   # 任务日志
│   │   │   │   └── LogsPage.tsx
│   │   │   ├── settings/              # 系统设置
│   │   │   │   └── SettingsPage.tsx
│   │   │   ├── debug/                 # 调试（含执行时间线）
│   │   │   │   └── DebugPage.tsx
│   │   │   └── onboarding/           # 首次使用引导
│   │   │       └── OnboardingPage.tsx
│   │   │
│   │   ├── components/                 # 通用组件
│   │   │   ├── EmptyState.tsx         # 统一空状态
│   │   │   ├── LoadingState.tsx       # 统一加载态
│   │   │   ├── ErrorState.tsx         # 统一错误态
│   │   │   ├── NotificationBell.tsx   # 通知铃铛
│   │   │   └── ExecutionTimeline.tsx  # 执行时间线(甘特图)
│   │   │
│   │   ├── hooks/
│   │   │   ├── useIpc.ts             # SWR 封装的 IPC 调用
│   │   │   ├── useIpcEvent.ts        # 事件推送监听
│   │   │   ├── useTheme.ts           # 主题切换
│   │   │   └── useNotification.ts    # 通知 Hook
│   │   │
│   │   └── styles/
│   │       ├── global.css
│   │       └── themes/
│   │           ├── light.css
│   │           └── dark.css
│   │
│   └── shared/                          # 跨进程共享
│       ├── constants.ts
│       ├── agentTypes.ts
│       └── ipcChannels.ts
│
├── tests/
│   ├── unit/
│   │   ├── database/
│   │   ├── llm/
│   │   ├── agent/
│   │   ├── memory/
│   │   └── channel/
│   └── integration/
│       ├── agent-flow.test.ts
│       ├── memory-flow.test.ts
│       └── channel-flow.test.ts
│
└── resources/
    └── icon.png
```

---

## 子文件索引

| 文件 | 内容 |
|------|------|
| [01-phase1-scaffold-db.md](./01-phase1-scaffold-db.md) | Phase 1: 项目脚手架 + 数据库（含 FTS5） |
| [02-phase2-llm.md](./02-phase2-llm.md) | Phase 2: LLM 客户端层 + 成本追踪 |
| [03-phase3-agent-mvp.md](./03-phase3-agent-mvp.md) | Phase 3: Agent MVP（单 Agent + IntentClassifier） |
| [04-phase4-memory.md](./04-phase4-memory.md) | Phase 4: 记忆系统（FTS5 全文检索） |
| [05-phase5-channel-feishu.md](./05-phase5-channel-feishu.md) | Phase 5: Channel 架构 + 飞书（进度卡片 / slash 命令） |
| [06-phase6-multi-agent.md](./06-phase6-multi-agent.md) | Phase 6: 多 Agent 协作 + Worker 线程池（混合执行） |
| [07-phase7-ipc-dashboard.md](./07-phase7-ipc-dashboard.md) | Phase 7: IPC + Dashboard UI（SWR / 事件推送 / 完整 UI） |
| [08-phase8-deploy.md](./08-phase8-deploy.md) | Phase 8: 启动编排 + 部署 + 健康检查 + 优雅关闭 |

---

## 实施顺序与依赖

```
MVP 全链路 (~10天):
Phase 1: 脚手架 + 数据库 ─┐
Phase 2: LLM 客户端       ─┼─→ Phase 3: Agent MVP ──→ Phase 5: Channel + 飞书
Phase 4: 记忆系统         ─┘                          ↓
                                                    MVP 可用 ✅

迭代 1 (~7天):
Phase 6: 多 Agent + Worker 线程池 ──→ Phase 7: Dashboard UI
                                            ↓
                                      管理界面可用 ✅

迭代 2 (~3天):
Phase 8: 部署 + 运维
     ↓
  生产就绪 ✅
```
