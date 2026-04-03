# Nexora（灵枢）重写蓝图

> 本文档记录当前项目的完整总结和重写时应保留的设计思路，作为新架构的参考基础。

---

## 一、项目定位

**Nexora（灵枢）** 是一个多用户、多 Agent 协作的 AI 助手桌面平台。

- 基于 Electron + React + TypeScript
- 支持三层 Agent 层级体系（Director → Manager → Worker）
- 双 LLM 架构（便宜模型路由 + 强模型执行）
- 多渠道接入（飞书/Lark）
- 多工作空间隔离

---

## 二、当前技术栈

| 层面 | 技术 | 版本 |
|------|------|------|
| 桌面框架 | Electron | 41 |
| 前端框架 | React | 19 |
| UI 组件库 | Arco Design | 2.66 |
| CSS 方案 | UnoCSS | 66 |
| 路由 | react-router | 7 |
| 数据请求 | SWR | - |
| 数据库 | better-sqlite3 | 12 |
| 语言 | TypeScript | 5.9 |
| 构建工具 | electron-vite + esbuild | 5 |
| 测试框架 | Vitest | 4 |
| 日志 | pino | 10 |
| 渠道 SDK | @larksuiteoapi/node-sdk | 1.59 |

---

## 三、当前架构总览

### 3.1 三进程 Electron 架构

```
┌─────────────────────────────────────────────────┐
│                  Renderer (React)                │
│   13+ 页面 / Arco Design / UnoCSS / SWR         │
└──────────────────────┬──────────────────────────┘
                       │ IPC (43 通道, 20 桥文件)
┌──────────────────────┴──────────────────────────┐
│                  Preload (桥接)                   │
└──────────────────────┬──────────────────────────┘
                       │
┌──────────────────────┴──────────────────────────┐
│               Main Process (Node.js)             │
│                                                   │
│  ┌─────────┐ ┌─────────┐ ┌─────────┐            │
│  │  Agent   │ │   LLM   │ │ Database│            │
│  │ 三层层级 │ │ 双客户端 │ │ SQLite  │            │
│  └─────────┘ └─────────┘ └─────────┘            │
│  ┌─────────┐ ┌─────────┐ ┌─────────┐            │
│  │ Memory  │ │  Tool   │ │ Channel │            │
│  │ 记忆系统 │ │ 工具注册 │ │ 多渠道  │            │
│  └─────────┘ └─────────┘ └─────────┘            │
│  ┌─────────┐ ┌─────────┐ ┌─────────┐            │
│  │  Skill  │ │ Script  │ │ Worker  │            │
│  │ 技能库  │ │ 脚本系统 │ │  线程池  │            │
│  └─────────┘ └─────────┘ └─────────┘            │
└──────────────────────────────────────────────────┘
```

### 3.2 十大子系统

| # | 子系统 | 文件数 | 职责 |
|---|--------|-------|------|
| 1 | Agent 系统 | ~30 | Director → Manager → Worker 三层层级，意图分类，任务规划与执行 |
| 2 | Database | ~20 | SQLite + 16 个 Repository，Schema v9，9 次迁移 |
| 3 | LLM 集成 | ~10 | 双客户端（Router + Executor），支持 Claude / OpenAI / CodePlan |
| 4 | Memory | ~8 | 长期 / 短期 / Agent 记忆，FTS5 全文检索 |
| 5 | Bridge/IPC | ~20 | 43 个 IPC 通道，20 个桥文件，type-safe 通信 |
| 6 | Channel | ~8 | 多渠道消息接入（飞书），SessionManager |
| 7 | Tool | ~10 | ToolRegistry + 8 个内置工具 |
| 8 | Skill | ~3 | 技能库 + 版本管理 + 更新提案 |
| 9 | Script | ~4 | 脚本加载 / 执行 / 匹配 |
| 10 | Worker Pool | ~3 | 多线程隔离执行，独立打包 |

### 3.3 Agent 层级体系

```
DirectorAgent（顶层 - 用户入口，意图路由）
│
├── ResearchManager（研究领域）
│   ├── ResearchAgent      — 信息搜集与研究
│   └── SummaryAgent       — 内容总结
│
├── DevManager（开发领域）
│   ├── CodingAgent        — 代码编写
│   ├── FileAgent          — 文件操作
│   └── TestAgent          — 测试执行
│
├── ContentManager（内容领域）
│   └── DesignAgent        — 设计生成
│
├── DataManager（数据领域）
│   ├── ETLAgent           — 数据处理
│   └── VizAgent           — 数据可视化
│
└── ScriptManager（脚本领域）
    └── ScriptWriterAgent  — 脚本编写
```

### 3.4 数据库表结构（Schema v9）

**核心表：**
- `users` — 用户
- `workspaces` — 工作空间（多租户隔离）
- `user_channels` — 用户渠道绑定
- `conversations` / `messages` — 对话与消息
- `memories` + FTS5 索引 — 长期记忆与全文搜索
- `agents` / `agent_skills` — Agent 配置与技能绑定
- `skills` / `skill_versions` / `skill_update_proposals` — 技能系统
- `traces` / `spans` — 追踪日志
- `chat_rooms` / `chat_messages` — 聊天室

**遗留表：** `_legacy_task_logs`、`_legacy_agent_configs`、`_legacy_skill_configs`

### 3.5 前端页面

| 页面 | 功能 |
|------|------|
| Dashboard | 总览统计 |
| ChatRoom | 聊天交互主界面 |
| AgentList / AgentConfig / AgentConfigChat | Agent 管理与配置 |
| TopologyPage | Agent 拓扑关系图 |
| SkillList / SkillEdit / SkillVersions / SkillProposals | 技能管理 |
| TraceList / TraceDetail / Logs | 日志追踪 |
| Users / UserDetail | 用户管理 |
| Workspaces | 工作空间管理 |
| Conversations | 历史对话 |
| Settings | 系统设置 |
| Onboarding | 初始引导 |

### 3.6 数据规模

- 主进程 TS 文件：~139 个
- 渲染进程 TS/TSX 文件：~51 个
- 测试文件：~76 个（4800+ 行）
- IPC 通道：43 个
- 数据库表：15+ 张

---

## 四、当前存在的问题

### 4.1 架构层面

| 问题 | 说明 |
|------|------|
| **系统过度复杂** | 10 个子系统、139 个主进程文件、20 个桥文件，对 0.1.0 版本来说过重 |
| **Agent 系统迭代痕迹重** | 从 Coordinator → Director 经历多次重构，概念和接口不统一 |
| **IPC 桥膨胀** | 43 个通道、20 个桥文件，每加一个功能需要改 4 个地方（bridge + preload + channel + 前端） |
| **WorkerPool 性价比低** | 多线程带来大量序列化/通信开销，工具执行还是回主线程，实际并行收益有限 |

### 4.2 数据层面

| 问题 | 说明 |
|------|------|
| **Schema 迭代 9 版** | 频繁迁移导致 legacy 表堆积 |
| **表结构冗余** | conversations/messages 与 chat_rooms/chat_messages 功能重叠 |
| **迁移脚本累积** | 9 个迁移函数链式调用，新开发者理解成本高 |

### 4.3 功能层面

| 问题 | 说明 |
|------|------|
| **功能分散但不完整** | Script、Skill、Channel 系统都是半完成状态 |
| **前端页面多但粗糙** | 13+ 页面缺乏统一设计体系和交互流程 |
| **缺少文档** | 无 .env.example，README 是 Gitee 默认模板 |
| **Agent 能力空壳多** | 很多 Agent（DesignAgent、VizAgent 等）注册了但实际能力有限 |

### 4.4 工程层面

| 问题 | 说明 |
|------|------|
| **Worker 路径硬编码** | WorkerPool 中 Worker 路径指向特定输出目录 |
| **原生依赖痛点** | better-sqlite3 需要频繁 rebuild，跨平台编译容易出问题 |
| **Bootstrap 过长** | 启动流程 15+ 步，耦合严重 |

---

## 五、重写时应保留的设计思路

### 5.1 双 LLM 架构（Router + Executor）

**核心思路：** 用便宜模型做意图分类和路由，用强模型做实际任务执行。

**保留原因：**
- 大幅降低 token 成本（路由只需简单分类，不需要强模型）
- 响应速度更快（路由模型通常更快）
- 职责分离清晰

**重写建议：**
- 保持双客户端架构
- 简化 RotatingClient 的 API key 轮换逻辑
- 统一 provider 接口（当前 Claude/OpenAI/CodePlan 各自实现）

```
用户输入 → Router（便宜快速）→ 意图分类 → Executor（强大精准）→ 任务执行
```

---

### 5.2 三层 Agent 层级（Director → Manager → Worker）

**核心思路：** 模仿组织架构，顶层指挥 → 中层管理 → 底层执行。

**保留原因：**
- 复杂任务的自然分解方式
- 每层职责明确，便于扩展
- Manager 层提供领域隔离

**重写建议：**
- 简化注册机制（当前 bootstrap 中注册流程过于繁琐）
- Agent 配置数据驱动化（而非硬编码 factory）
- 先实现 Director + Worker 两层，Manager 按需引入

```
Director：理解意图 → 选择执行路径 → 编排子任务
Manager：领域协调 → 分配给合适的 Worker
Worker：专注执行 → 调用工具 → 返回结果
```

---

### 5.3 Workspace 隔离的多租户设计

**核心思路：** 所有数据按 workspace 隔离，支持多用户多空间。

**保留原因：**
- 数据安全隔离
- 支持不同项目 / 团队独立配置
- Agent、记忆、对话、技能全部 workspace 级别

**重写建议：**
- 保持 workspaceId 作为全局隔离维度
- 简化 workspace 创建流程
- 考虑默认 workspace 的自动创建

---

### 5.4 Agent 记忆系统（长期 + 短期 + FTS5）

**核心思路：** Agent 拥有记忆能力，支持跨对话的知识积累。

**保留原因：**
- 长期记忆让 Agent 具备持续学习能力
- 短期记忆提供对话上下文
- FTS5 全文搜索支持高效检索相关记忆
- 记忆分类（summary/preference/knowledge/experience）结构合理

**重写建议：**
- 保持三层记忆架构（短期 + 长期 + Agent 专属）
- FTS5 全文搜索必须保留
- 简化 MemoryExtractor / MemorySummarizer 的触发逻辑
- 考虑引入向量搜索作为补充

```
短期记忆（对话上下文）→ 摘要提取 → 长期记忆（持久化 + FTS5 检索）
                                   ↓
                          Agent 专属记忆（跨对话知识）
```

---

### 5.5 Trace/Span 追踪体系

**核心思路：** 类 OpenTelemetry 的分布式追踪，记录 Agent 执行全链路。

**保留原因：**
- 调试复杂 Agent 链路的必备能力
- 可追溯每次 LLM 调用的 token 消耗和耗时
- 支持成本分析和性能优化

**重写建议：**
- 保持 Trace（顶层执行）→ Span（嵌套步骤）的二级结构
- Span 类型保留：agent_run / tool_call / llm_call
- 简化 TraceLogger 接口
- 考虑异步写入避免阻塞主流程

```
Trace（一次完整交互）
├── Span: Director 意图分类 (llm_call)
├── Span: Manager 任务分配 (agent_run)
│   ├── Span: Worker 执行 (agent_run)
│   │   ├── Span: 工具调用 (tool_call)
│   │   └── Span: LLM 生成 (llm_call)
│   └── Span: Worker 执行 (agent_run)
└── Span: 结果汇总 (llm_call)
```

---

### 5.6 Type-Safe IPC 通信模式

**核心思路：** 主进程和渲染进程之间的通信全部类型安全。

**保留原因：**
- 编译时发现 IPC 接口不匹配
- 统一的通道定义避免魔法字符串
- 事件通道（EVENT_*）和请求通道分离清晰

**重写建议：**
- 保留 IPC 通道集中定义（ipcChannels.ts）
- 大幅减少通道数量（当前 43 个太多）
- 考虑自动生成 bridge + preload 代码，减少手动同步
- 合并相似功能的通道

---

### 5.7 事件驱动的 Agent 通信（AgentBus）

**核心思路：** Agent 之间通过事件总线通信，解耦直接调用。

**保留原因：**
- Agent 之间松耦合
- 支持异步和广播通信
- 便于监控和日志记录

**重写建议：**
- 保持事件驱动模式
- 简化事件类型定义
- 考虑是否需要跨线程 AgentBus（当前 WorkerPool 场景）

---

### 5.8 工具注册与限制机制（ToolRegistry）

**核心思路：** 中央工具注册表 + 按 Agent 限制可用工具。

**保留原因：**
- 工具统一管理，避免散落
- 通过 `allowed_tools` 精细控制每个 Agent 的能力边界
- 安全隔离（不同 Agent 不同权限）

**重写建议：**
- 保持 ToolRegistry 中心注册模式
- Tool 接口保持简洁（name / description / parameters / execute）
- 考虑工具的懒加载和动态注册

---

### 5.9 多渠道接入架构（Channel System）

**核心思路：** 可插拔的渠道系统，支持不同消息来源。

**保留原因：**
- 架构上支持飞书 / 钉钉 / Slack 等多种渠道
- Plugin 模式便于扩展
- SessionManager 统一管理跨渠道会话

**重写建议：**
- 保持 Plugin 架构
- 简化 ChannelManager 和 SessionManager 的交互
- 先实现 UI 直连（ChatService），渠道接入作为可选扩展

---

### 5.10 技能系统（Skill System）

**核心思路：** Agent 的能力通过"技能"定义，支持版本管理和协作改进。

**保留原因：**
- 技能是 Agent 能力的可复用单元
- 版本管理支持技能迭代
- 更新提案机制支持多人协作改进

**重写建议：**
- 简化技能结构（当前 skills + skill_versions + skill_update_proposals 三张表可能过重）
- 技能与 Agent 的绑定关系保持灵活
- 考虑文件系统优先、数据库备份的混合存储

---

## 六、重写时可以舍弃的部分

| 舍弃项 | 原因 |
|--------|------|
| WorkerPool 多线程执行 | 复杂度高收益低，Agent 执行改为主线程异步即可 |
| 20 个 Bridge 文件 | 合并为少数几个模块化 bridge |
| Legacy 迁移链 | 全新 Schema，不需要迁移历史 |
| 半完成的 Script 系统 | 重新设计，当前实现不完整 |
| 硬编码的 Agent 工厂 | 改为数据驱动的 Agent 注册 |
| 冗余的对话表 | conversations/messages 和 chat_rooms/chat_messages 合并 |

---

## 七、附录：关键文件索引（当前版本）

| 文件 | 作用 |
|------|------|
| `src/main/index.ts` | Electron 主进程入口 |
| `src/main/bootstrap.ts` | 系统初始化（15+ 步） |
| `src/preload.ts` | IPC 桥导出 |
| `src/renderer/main.tsx` | React 应用入口 |
| `src/renderer/router.tsx` | 路由定义 |
| `src/shared/ipcChannels.ts` | IPC 通道契约 |
| `src/main/database/schema.ts` | 数据库 Schema |
| `src/main/database/migrations.ts` | 迁移脚本 |
| `src/main/agent/DirectorAgent.ts` | Agent 顶层 |
| `src/main/agent/BaseAgent.ts` | Agent 基类 |
| `src/main/llm/ClaudeClient.ts` | LLM 客户端 |
| `src/main/memory/LongTermMemory.ts` | 长期记忆 |
| `src/main/tool/ToolRegistry.ts` | 工具注册 |
| `src/main/log/TraceLogger.ts` | 追踪日志 |
| `electron.vite.config.ts` | 构建配置 |

---

*文档创建日期：2026-04-03*
*用途：作为 Nexora 重写的参考蓝图，保留核心设计思路，指导新架构设计*
