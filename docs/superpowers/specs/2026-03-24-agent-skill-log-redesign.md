# Nexora Agent / Skill / 日志系统模块化重构设计

> 日期：2026-03-24
> 状态：Draft v3（二次审查修复）
> 范围：后端架构 + 前端 UI，三个子系统并行推进

---

## 1. 概述

对 Nexora 的三个核心子系统进行模块化重构：

| 子系统 | 现状 | 目标 |
|--------|------|------|
| Agent | 三层固定架构（Director→Manager→Worker），硬编码 | 扁平化、用户可自由创建/配置，每个 Agent 有独立聊天室 |
| Skill | 已有基础框架（SkillLoader + skill_configs 表 + SKILL.md 文件），但缺少 UI 创建、版本管理、自我进化 | 在现有基础上扩展：UI 创建 + 版本管理 + Agent 自我进化 + 审核机制 |
| 日志 | 双轨制（TaskLog 持久化 + AgentLogger 内存环形缓冲） | 统一 Trace/Span 链路追踪，持久化，完整执行链路可查 |

**核心理念**：Agent 读 Skill（知识）、用 Tool（工具）执行任务，日志系统记录完整链路。

### 1.1 现有 Skill 系统盘点

当前代码库已有一套 Skill 系统，本次重构是在此基础上**扩展增强**，不是从零开始：

| 现有组件 | 文件路径 | 处理方式 |
|---------|---------|---------|
| `SkillTypes.ts` | `src/main/skill/SkillTypes.ts` | 扩展接口字段 |
| `SkillLoader.ts` | `src/main/skill/SkillLoader.ts` | 扩展，支持从数据库加载 |
| `SkillRepository.ts` | `src/main/skill/SkillRepository.ts` | 重构，适配新表结构 |
| `skillBridge.ts` | `src/main/bridge/skillBridge.ts` | 扩展，增加新 IPC 通道 |
| `skill_configs` 表 | `src/main/database/schema.ts` | 迁移数据到新 `skills` 表 |
| `BaseAgent.setSkills()` | `src/main/agent/BaseAgent.ts` | 保留，适配新数据结构 |
| IPC: `SKILL_LIST/GET/TOGGLE` | `src/shared/ipcChannels.ts` | 保留并扩展 |

---

## 2. Skill 系统

### 2.1 核心概念

**Skill = Markdown 知识文档**，加载到 Agent 的 System Prompt 中，指导 Agent 如何完成特定类型的任务。

| 概念 | 定义 | 类比 |
|------|------|------|
| Skill | Markdown 文件，描述知识、流程、指令 | 员工操作手册/SOP |
| Tool | 可执行的工具（命令、文件操作、HTTP） | 员工手边的工具箱 |
| Agent | 读 Skill、用 Tool 执行任务的执行者 | 员工本人 |

Skill 告诉 Agent **怎么做**，Tool 让 Agent **能做到**。

### 2.2 数据模型

新 `skills` 表取代现有 `skill_configs` 表，增加内容存储、版本管理、自我进化等能力：

```sql
CREATE TABLE skills (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,                  -- 技能名（如 'data-analysis'）
  display_name TEXT NOT NULL,          -- 显示名（如 '数据分析'）
  description TEXT NOT NULL,           -- 简短描述（用于 UI 展示和 LLM 匹配）
  content TEXT NOT NULL,               -- Markdown 内容（核心）
  version INTEGER DEFAULT 1,           -- 当前版本号
  tags TEXT DEFAULT '[]',              -- JSON 标签数组

  source TEXT DEFAULT 'user',          -- 'builtin' | 'user' | 'file'
  file_path TEXT,                      -- source='file' 时的文件路径

  -- 权限声明（从现有 SkillFrontmatter 迁移）
  allowed_tools TEXT DEFAULT '[]',     -- JSON，声明该 Skill 需要哪些 Tool
  allowed_agents TEXT DEFAULT '[]',    -- JSON，声明哪些 Agent 可用

  -- 自我进化控制
  auto_approve INTEGER DEFAULT 0,      -- 0=Agent更新需审核, 1=自动生效

  is_active INTEGER DEFAULT 1,
  created_by TEXT,
  workspace_id TEXT,
  created_at INTEGER DEFAULT (unixepoch()),
  updated_at INTEGER DEFAULT (unixepoch()),

  UNIQUE(name, workspace_id)            -- 同一 workspace 内名称唯一
);
```

### 2.3 Skill 与 Agent 绑定

```sql
CREATE TABLE agent_skills (
  agent_id TEXT NOT NULL,
  skill_id TEXT NOT NULL,
  priority INTEGER DEFAULT 0,          -- 加载优先级（多个 Skill 时排序）
  PRIMARY KEY (agent_id, skill_id),
  FOREIGN KEY (agent_id) REFERENCES agents(id) ON DELETE CASCADE,
  FOREIGN KEY (skill_id) REFERENCES skills(id) ON DELETE CASCADE
);
```

> **注意**：不存储 `workspace_id`，通过 JOIN `agents` 或 `skills` 表获取。

### 2.4 版本管理

```sql
CREATE TABLE skill_versions (
  id TEXT PRIMARY KEY,
  skill_id TEXT NOT NULL,
  version INTEGER NOT NULL,            -- 版本号（递增）
  content TEXT NOT NULL,               -- 该版本的 Markdown 内容
  change_note TEXT,                    -- 变更说明
  created_by TEXT,                     -- 'system' | userId | agentName
  created_at INTEGER DEFAULT (unixepoch()),
  FOREIGN KEY (skill_id) REFERENCES skills(id) ON DELETE CASCADE,
  UNIQUE(skill_id, version)
);
```

**机制**：
- `skills.content` 始终是当前生效版本，`skills.version` 记录当前版本号。
- 每次编辑保存时，旧内容自动存入 `skill_versions`，版本号 +1。
- 用户可在 UI 中查看历史版本、Diff 对比、一键回滚。
- 回滚 = 将历史版本的 content 复制到 skills 表，同时产生新版本记录。

### 2.5 Skill 自我进化机制

Agent 在执行任务后具备反思总结的能力，可以提出对 Skill 的改进。

**进化循环**：

```
Agent 执行任务，加载 Skill
     ↓
执行过程中遇到问题/发现更好的做法
     ↓
Agent 自动反思总结
     ↓
提交 Skill 更新提案
     ↓
检查 auto_approve 设置
  ├─ 开启 → 直接生效，创建新版本
  └─ 关闭 → 进入待审核队列 → 通知用户 → 人工审核
```

#### 2.5.1 触发机制

**何时触发反思**：任务完成后（无论成功/失败），系统在 Agent 的最后一轮 LLM 调用中注入反思指令。不是每次都触发——仅当任务执行过程中出现以下信号时：
- Tool 调用失败后重试成功（说明 Skill 中缺少对该场景的说明）
- 执行步骤与 Skill 描述的流程不一致
- Agent 自行发现了更优做法

**如何让 Agent 提出更新**：注册一个内置 Tool `propose_skill_update`：

```typescript
// 新增内置 Tool
class ProposeSkillUpdateTool implements ToolExecutor {
  definition = {
    type: 'function',
    function: {
      name: 'propose_skill_update',
      description: '当你发现当前 Skill 的内容可以改进时，提交更新提案',
      parameters: {
        type: 'object',
        properties: {
          skill_name: { type: 'string', description: '要更新的 Skill 名称' },
          proposed_content: { type: 'string', description: '改进后的完整 Markdown 内容' },
          change_summary: { type: 'string', description: '变更说明：改了什么、为什么改' }
        },
        required: ['skill_name', 'proposed_content', 'change_summary']
      }
    }
  }
}
```

在 Agent 执行完主任务后的反思阶段，System Prompt 中注入：

```
--- 任务完成后反思 ---
回顾你刚才执行任务时使用的 Skill，如果你发现：
1. 有步骤描述不准确或缺失
2. 有更好的做法没有记录
3. 遇到了 Skill 中没有提到的问题
请使用 propose_skill_update 工具提交改进建议。
如果 Skill 已经足够好，则无需操作。
```

#### 2.5.2 更新审核队列

```sql
CREATE TABLE skill_update_proposals (
  id TEXT PRIMARY KEY,
  skill_id TEXT NOT NULL,
  proposed_by TEXT NOT NULL,           -- 提交更新的 Agent 名称
  current_content TEXT NOT NULL,       -- 当前内容（方便对比）
  proposed_content TEXT NOT NULL,      -- 提议的新内容
  change_summary TEXT,                 -- Agent 写的变更说明
  status TEXT DEFAULT 'pending',       -- pending/approved/rejected
  reviewed_by TEXT,                    -- 审核人
  reviewed_at INTEGER,
  created_at INTEGER DEFAULT (unixepoch()),
  FOREIGN KEY (skill_id) REFERENCES skills(id) ON DELETE CASCADE
);
```

**UI**：
- 通知提醒：有待审核的 Skill 更新时显示徽标。
- 审核页面：Diff 视图对比当前版本 vs 提议版本。
- 一键批准 / 拒绝 / 编辑后批准。
- 批准后自动创建新版本。

### 2.6 创建方式

**UI 创建**（简单 Skill）：
- 内置 Markdown 编辑器
- 填写名称、描述、标签
- 编写 Skill 内容
- 预览效果

**文件加载**（复杂 Skill）：
- 保留现有 `SkillLoader` 的扫描机制，扫描 `builtin/` 和 `custom/` 目录
- 保持 `SKILL.md` frontmatter 格式兼容：

```markdown
---
name: data-analysis
description: 指导 Agent 进行数据分析的标准流程
version: 1.0.0
allowed-tools:
  - file_operation
  - run_command
allowed-agents:
  - DataAgent
tags:
  - 数据
  - 分析
---

# 数据分析流程

## 步骤
1. 读取数据文件，确认格式和字段
2. 检查文件编码，优先使用 UTF-8
3. ...
```

- 文件 Skill 同步到数据库时 `source='file'`，保持双向同步
- 提供手动"重新加载文件 Skill"按钮（不做运行时文件监听，避免复杂度）

### 2.7 加载机制

保留现有 `BaseAgent.getEnhancedSystemPrompt()` 的注入方式，扩展为从数据库加载：

```
[基础 System Prompt]
+ [Skill 内容（按 priority 排序，最大 6000 字符）]
+ [工作记忆（最大 2000 字符）]
+ [用户记忆（最大 2000 字符）]
```

### 2.8 Tool 系统

Tool 保持现有 ToolRegistry + ToolExecutor 架构不变，新增一个内置 Tool：

| Tool 名称 | 功能 | 类型 |
|-----------|------|------|
| `run_command` | 系统命令执行 | 现有 |
| `file_operation` | 文件读写操作 | 现有 |
| `http_request` | HTTP 请求 | 现有 |
| `propose_skill_update` | 提交 Skill 更新提案 | **新增** |

### 2.9 现有 Skill 系统迁移

| 现有 | 迁移方式 |
|------|---------|
| `skill_configs.name` | → `skills.name` |
| `skill_configs.enabled` | → `skills.is_active` |
| `skill_configs.workspace_id` | → `skills.workspace_id` |
| `skill_configs.config_json` | → 丢弃（当前无实际使用场景，如需保留可在 `skills.tags` 中存储关键配置项） |
| `skill_configs.id` (INTEGER AUTOINCREMENT) | → `skills.id` (TEXT)，使用 UUID 生成新 ID |
| `SkillLoader` 扫描的 SKILL.md 内容 | → `skills.content`（首次迁移时从文件读取写入） |
| `Skill.version` ('1.0.0' 语义版本) | → `skills.version` (INTEGER 1)，迁移时统一设为 1，后续递增 |
| `Skill.allowedTools` | → `skills.allowed_tools` |
| `Skill.allowedAgents` | → `skills.allowed_agents` |
| `SkillRepository` | → 重写，操作新 `skills` 表 |
| `SkillLoader` | → 保留文件扫描能力，但改为同步到数据库 |
| IPC `SKILL_LIST/GET/TOGGLE` | → 保留通道名，扩展返回数据结构 |
| IPC `SKILL_INSTALL/UNINSTALL` | → 废弃，由 `SKILL_CREATE/DELETE` 取代 |

**迁移容错**：
- 文件 Skill 迁移时，如果 `SKILL.md` 文件不存在（用户手动删除），跳过该条记录并记录警告日志。
- `skill_configs` 中有记录但文件不存在的情况：仅迁移 `name` 和 `is_active` 状态，`content` 设为空占位（标记 `is_active=0`）。

---

## 3. Agent 系统重构

### 3.1 核心变化

从固定三层架构（Director→Manager→Worker）→ 扁平化可自由组织。

- 废弃硬编码的四经理结构
- Agent 完全扁平化，用户可自由创建/删除/配置
- 每个 Agent 独立配置 LLM、Skill、Tool、权限
- 每个 Agent 有独立聊天室
- Director 变为可选的路由 Agent

### 3.2 数据模型

```sql
CREATE TABLE agents (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,                    -- 内部名称
  display_name TEXT NOT NULL,            -- 显示名称（如"小明-前端开发"）
  avatar TEXT,                           -- 头像（emoji 或图片路径）
  description TEXT,                      -- 角色描述
  system_prompt TEXT NOT NULL,           -- 基础 System Prompt

  -- LLM 配置（独立于全局，为空则用全局配置）
  llm_provider TEXT,
  llm_model TEXT,
  llm_api_key_encrypted TEXT,            -- 使用 Electron safeStorage API 加密
  llm_base_url TEXT,

  -- 工具权限
  allowed_tools TEXT DEFAULT '[]',       -- JSON，可用的 Tool 名称列表

  -- 执行配置
  execution TEXT DEFAULT 'main',         -- 'main' | 'worker'（执行线程模式）
  max_tool_rounds INTEGER DEFAULT 20,
  timeout_ms INTEGER DEFAULT 300000,

  -- 角色
  role TEXT DEFAULT 'executor',          -- 'router' | 'executor'（取代旧 agentLayer）
  is_template INTEGER DEFAULT 0,         -- 是否为模板 Agent

  -- 状态
  is_active INTEGER DEFAULT 1,

  -- 归属
  created_by TEXT,
  workspace_id TEXT,
  created_at INTEGER DEFAULT (unixepoch()),
  updated_at INTEGER DEFAULT (unixepoch()),

  FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL,
  FOREIGN KEY (workspace_id) REFERENCES workspaces(id) ON DELETE CASCADE
);
```

### 3.3 从 agent_configs 迁移

| 旧字段 (`agent_configs`) | 新字段 (`agents`) | 转换规则 |
|--------------------------|-------------------|---------|
| `id` | `id` | 直接保留 |
| `name` | `name` | 直接保留 |
| — | `display_name` | 默认值 = `name`（NOT NULL 要求） |
| — | `avatar` | 默认 NULL |
| `description` | `description` | 直接保留 |
| `system_prompt` | `system_prompt` | 直接保留 |
| `capabilities` (JSON) | `allowed_tools` | 映射关系：`'coding'→['run_command','file_operation']`, `'research'→['http_request']`, 其他→`'[]'` |
| `llm_model` | `llm_model` | 直接保留 |
| — | `llm_provider` / `llm_api_key_encrypted` / `llm_base_url` | 默认 NULL（使用全局配置） |
| `is_active` | `is_active` | 直接保留 |
| `is_template` | `is_template` | 直接保留 |
| `user_id` | `created_by` | 重命名 |
| `workspace_id` | `workspace_id` | 直接保留 |
| `created_at` / `updated_at` | `created_at` / `updated_at` | TEXT→INTEGER (unixepoch 转换) |

**API Key 加密方案**：使用 Electron 的 `safeStorage.encryptString()` / `safeStorage.decryptString()` API，密钥由操作系统的密钥链管理（Windows: DPAPI, macOS: Keychain, Linux: libsecret）。

### 3.4 Agent 独立聊天室

每个 Agent 拥有自己的聊天室，用户可直接与单个 Agent 对话，不经过 Director 路由。

```sql
ALTER TABLE chat_rooms ADD COLUMN agent_id TEXT REFERENCES agents(id);
-- agent_id 为空 = 全局聊天室（走 Director 路由）
-- agent_id 非空 = Agent 专属聊天室（直接对话该 Agent）
```

**交互流程**：
1. 用户在侧边栏看到所有 Agent 的聊天室入口
2. 点击某个 Agent → 进入该 Agent 专属聊天室
3. 消息直接发给该 Agent，不经过意图分类和路由
4. Agent 加载自己绑定的 Skill，使用自己被授权的 Tool 执行

**实现方式**：复用现有 `CHAT_SEND` IPC 通道，在 `ChatService.sendMessage()` 内部根据 `chat_rooms.agent_id` 判断路由——为空走 Director，非空直接调用对应 Agent。不新增 IPC 通道。

**ChatService 改造要点**：
1. `sendMessage()` 中查询 `chat_rooms` 获取 `agent_id`
2. 若 `agent_id` 非空，直接实例化对应 Agent 执行（跳过 Director/IntentClassifier）
3. `ChatService` 构造函数目前接受 `CoordinatorFactory`，需额外注入 Agent 查找能力（如 `AgentRepository`）
4. Agent 专属聊天室的消息不触发意图分类和任务分配流程

### 3.5 Director 的角色变化

Director 不再是硬编码的固定层级，变为**可选的路由 Agent**：

- 全局聊天室仍由 Director 接收消息并做意图分类、任务分配
- Director 本身也是一个 Agent（`role='router'`），可以被配置和自定义
- 用户也可以不用 Director，直接和某个 Agent 聊
- Director 通过 `agents` 表中所有 active Agent 的描述来判断路由目标

### 3.6 Agent 管理 UI

- **Agent 列表页**：卡片式展示所有 Agent，显示状态、绑定的 Skill 数量、Tool 数量
- **Agent 创建/编辑页**：
  - 基本信息（名称、头像、描述）
  - System Prompt 编辑器
  - LLM 配置（可选独立配置或用全局）
  - Skill 绑定（多选列表，展示可用 Skill）
  - Tool 权限（勾选可用工具）
  - 高级设置（执行模式、超时、最大工具轮数）
- **Agent 聊天入口**：侧边栏直接列出所有 Agent，点击进入独立聊天室

### 3.7 旧 agentLayer 类型更新

现有 `AgentActivityEvent.agentLayer` 和 `AgentLogEntry.agentLayer` 的 `'director' | 'manager' | 'worker'` 枚举改为：

```typescript
type AgentRole = 'router' | 'executor'
```

所有使用 `agentLayer` 的接口统一更名为 `role`。

---

## 4. 日志系统重构

### 4.1 核心变化

从双轨制 → 统一的 Trace/Span 链路追踪系统，全部持久化。

取代现有的：
- `task_logs` 表（合并到 traces + spans）
- `AgentLogger` 内存环形缓冲（改为持久化 spans）

### 4.2 数据模型

```sql
-- Trace：一次完整的用户请求
CREATE TABLE traces (
  id TEXT PRIMARY KEY,
  conversation_id TEXT,
  room_id TEXT,
  agent_name TEXT,                       -- 顶层处理 Agent 名称（便于列表展示）
  user_id TEXT NOT NULL,
  workspace_id TEXT,
  input_text TEXT,                       -- 用户原始输入
  output_text TEXT,                      -- 最终输出
  status TEXT DEFAULT 'running',         -- running/completed/failed/cancelled
  total_duration_ms INTEGER,
  total_prompt_tokens INTEGER DEFAULT 0,
  total_completion_tokens INTEGER DEFAULT 0,
  created_at INTEGER DEFAULT (unixepoch()),
  completed_at INTEGER
);

-- Span：Trace 中的每一步操作
CREATE TABLE spans (
  id TEXT PRIMARY KEY,
  trace_id TEXT NOT NULL,
  parent_span_id TEXT,                   -- 父 Span（形成树形结构）
  seq INTEGER DEFAULT 0,                 -- 同级排序序号（保证顺序）

  agent_name TEXT NOT NULL,
  span_type TEXT NOT NULL,               -- 类型（见下表）
  name TEXT NOT NULL,                    -- 操作名称

  -- 输入输出（点击可查看）
  input TEXT,
  output TEXT,

  -- 指标
  status TEXT DEFAULT 'running',         -- running/completed/failed/cancelled
  duration_ms INTEGER,
  prompt_tokens INTEGER DEFAULT 0,
  completion_tokens INTEGER DEFAULT 0,

  -- 元数据
  metadata TEXT,                         -- JSON，额外信息

  created_at INTEGER DEFAULT (unixepoch()),
  completed_at INTEGER,

  FOREIGN KEY (trace_id) REFERENCES traces(id) ON DELETE CASCADE
);
```

> **FK 设计说明**：`traces` 表不对 `conversation_id`、`room_id` 等设置 FOREIGN KEY，因为日志数据具有审计性质——即使关联的对话或聊天室被删除，日志仍应保留用于回溯分析。`user_id` 和 `workspace_id` 同理。

CREATE INDEX idx_span_trace ON spans(trace_id, seq);
CREATE INDEX idx_span_agent ON spans(agent_name, created_at DESC);
CREATE INDEX idx_trace_room ON traces(room_id, created_at DESC);
CREATE INDEX idx_trace_user ON traces(user_id, created_at DESC);
CREATE INDEX idx_trace_workspace ON traces(workspace_id, created_at DESC);
```

### 4.3 Span 类型

| span_type | 含义 | input 记录 | output 记录 |
|-----------|------|-----------|-------------|
| `agent_run` | Agent 执行任务 | 任务描述 | 执行结果 |
| `llm_call` | 调用 LLM | messages 摘要 | LLM 回复 |
| `tool_call` | 调用 Tool | 工具名 + 参数 | 工具返回 |
| `skill_load` | 加载 Skill | Skill 名称 | 加载内容摘要 |
| `reflection` | Agent 反思总结 | 执行结果 | 反思结论 / Skill 更新提案 |

### 4.4 链路示例

```
Trace: "帮我分析这个 CSV 文件"
├─ Span[agent_run]: Director 接收 (seq=0)
│  ├─ Span[llm_call]: 意图分类 → "数据分析" (seq=0)
│  └─ Span[agent_run]: DataAgent 执行 (seq=1)
│     ├─ Span[skill_load]: 加载"数据分析流程 v3" (seq=0)
│     ├─ Span[llm_call]: 分析任务 → 决定先读文件 (seq=1)
│     ├─ Span[tool_call]: file_operation(read, data.csv) → 文件内容 (seq=2)
│     ├─ Span[llm_call]: 分析数据 → 决定执行 Python (seq=3)
│     ├─ Span[tool_call]: run_command(python analyze.py) → 分析结果 (seq=4)
│     ├─ Span[llm_call]: 生成报告 (seq=5)
│     └─ Span[reflection]: 反思 → 提议更新 Skill (seq=6)
```

### 4.5 task_logs 数据迁移

将现有 `task_logs` 每条记录转换为一个 Trace + 一个 `agent_run` Span：

| `task_logs` 字段 | → `traces` 字段 |
|-----------------|----------------|
| `id` | `id` |
| `conversation_id` | `conversation_id` |
| `user_id` | `user_id` |
| `workspace_id` | `workspace_id` |
| `agent_name` | `agent_name` |
| `input_summary` | `input_text` |
| `output_summary` | `output_text` |
| `status` | `status` |
| `duration_ms` | `total_duration_ms` |
| `prompt_tokens` | `total_prompt_tokens` |
| `completion_tokens` | `total_completion_tokens` |
| `created_at` | `created_at`（TEXT→INTEGER 转换） |
| `completed_at` | `completed_at`（TEXT→INTEGER 转换） |

对于有 `parent_task_id` 的记录，转换为 Span 的 `parent_span_id` 关系。

### 4.6 日志 UI

**Trace 列表页**：
- 表格展示所有请求：状态图标、Agent 名称、输入摘要、耗时、总 Token、时间
- 筛选：按 Agent、时间范围、状态、聊天室
- 搜索：全文搜索输入输出内容

**Trace 详情页**（点击某条 Trace）：
- 树形展示所有 Span（按 `seq` 排序）
- 每个 Span 显示：类型图标、名称、耗时、Token 数、状态
- **点击某个 Span → 右侧面板展示完整输入和输出**

**成本分析面板**：
- Token 消耗趋势图（按时间）
- Agent 使用量排名
- 按 LLM 模型统计成本

**导出**：
- 支持导出 Trace 数据为 JSON / CSV
- 用于离线分析或优化提示词

---

## 5. 需要清理的旧代码

| 旧模块 | 处理方式 |
|--------|---------|
| `CoordinatorAgent.ts` | 移除，由新的 Director Agent 配置取代 |
| `ManagerAgent.ts` / `WorkerAgent.ts` | 移除固定层级概念，Agent 统一为扁平结构。BaseAgent 保留 |
| `builtin/managers/*` | 移除，经理角色通过 Agent 配置实现 |
| `builtin/workers/*` | 转为内置 Agent 模板数据（`is_template=1`），不再硬编码类 |
| `AgentLogger.ts`（内存环形缓冲） | 移除，由 Trace/Span 持久化取代 |
| `task_logs` 表 | 迁移数据后**重命名为 `_legacy_task_logs`**（保留一个版本周期） |
| `agent_configs` 表 | 迁移数据后**重命名为 `_legacy_agent_configs`**（保留一个版本周期） |
| `skill_configs` 表 | 迁移数据后**重命名为 `_legacy_skill_configs`**（保留一个版本周期） |
| `SkillLoader.ts` | 保留文件扫描能力，重构为同步到数据库 |
| `SkillRepository.ts` | 重写，操作新 `skills` 表 |
| `TaskDispatcher.ts` / `TaskCollector.ts` | 评估是否保留，可能被 Director 的路由逻辑取代 |
| `IntentClassifier.ts` | 保留，作为 Director Agent 的内部能力 |
| `TaskPlanner.ts` / `PlanExecutor.ts` | 保留，作为复杂任务的编排能力 |
| `agentLayer` 类型引用 | 全局替换为 `role: 'router' | 'executor'` |

---

## 6. 数据库迁移策略

新增迁移版本（v5），按顺序执行，所有时间字段统一使用 `INTEGER` + `unixepoch()`：

```
步骤 1:  创建 skills 表
步骤 2:  创建 skill_versions 表
步骤 3:  创建 skill_update_proposals 表
步骤 4:  创建 agents 表
步骤 5:  创建 agent_skills 表
步骤 6:  从 skill_configs + 文件系统迁移数据到 skills 表
步骤 7:  从 agent_configs 迁移数据到 agents 表（字段映射见 3.3）
步骤 8:  为 chat_rooms 添加 agent_id 字段
步骤 9:  创建 traces 表
步骤 10: 创建 spans 表
步骤 11: 从 task_logs 迁移数据到 traces + spans（映射见 4.5）
步骤 12: 重命名旧表（不删除，保留回滚能力）：
         - task_logs → _legacy_task_logs
         - agent_configs → _legacy_agent_configs
         - skill_configs → _legacy_skill_configs
```

**回滚策略**：旧表仅重命名不删除。在下一个大版本（v6）的迁移中，确认新系统稳定后再执行 `DROP TABLE _legacy_*`。

---

## 7. IPC 通道规划

### Skill 相关

| 通道 | 动作 | 说明 |
|------|------|------|
| `SKILL_LIST` | 保留 | 扩展返回新字段（version, tags, source 等） |
| `SKILL_GET` | 保留 | 扩展返回完整内容 |
| `SKILL_TOGGLE` | 保留 | 切换 is_active |
| `SKILL_CREATE` | **新增** | UI 创建 Skill |
| `SKILL_UPDATE` | **新增** | 更新 Skill 内容（自动版本管理） |
| `SKILL_DELETE` | **新增** | 删除 Skill |
| `SKILL_VERSIONS` | **新增** | 获取版本历史 |
| `SKILL_ROLLBACK` | **新增** | 回滚到指定版本 |
| `SKILL_PROPOSALS` | **新增** | 获取待审核更新列表 |
| `SKILL_PROPOSAL_REVIEW` | **新增** | 审核更新（approve/reject） |
| `SKILL_RELOAD_FILES` | **新增** | 手动重新扫描文件 Skill |
| `SKILL_INSTALL` | 废弃 | 由 SKILL_CREATE 取代 |
| `SKILL_UNINSTALL` | 废弃 | 由 SKILL_DELETE 取代 |

### Agent 相关

| 通道 | 动作 | 说明 |
|------|------|------|
| `AGENT_LIST` | 保留 | 适配新 agents 表 |
| `AGENT_CONFIG_GET` | 保留 | 适配新字段 |
| `AGENT_CONFIG_CREATE` | 保留 | 适配新字段 |
| `AGENT_CONFIG_UPDATE` | 保留 | 适配新字段 |
| `AGENT_CONFIG_DELETE` | 保留 | 适配新表 |
| `AGENT_SKILLS_BIND` | **新增** | 绑定 Skill 到 Agent |
| `AGENT_SKILLS_UNBIND` | **新增** | 解绑 |
| `AGENT_SKILLS_LIST` | **新增** | 获取 Agent 绑定的 Skill 列表 |

> **注意**：不新增 `AGENT_DIRECT_CHAT` 通道。直接对话 Agent 复用现有 `CHAT_SEND`，在 `ChatService` 内部根据 `chat_rooms.agent_id` 路由。

### 日志相关

| 通道 | 动作 | 说明 |
|------|------|------|
| `TRACE_LIST` | **新增** | 获取 Trace 列表（支持筛选） |
| `TRACE_GET` | **新增** | 获取 Trace 详情（含所有 Span） |
| `TRACE_EXPORT` | **新增** | 导出 Trace 数据 |
| `SPAN_DETAIL` | **新增** | 获取单个 Span 的完整输入输出 |
| `COST_ANALYSIS` | **新增** | 获取成本分析数据 |
| `LOG_LIST` | 废弃 | 由 TRACE_LIST 取代 |
| `LOG_LIST_TREE` | 废弃 | 由 TRACE_GET 取代 |
| `LOG_COST_SUMMARY` | 废弃 | 由 COST_ANALYSIS 取代 |
| `AGENT_LOG_LIST` | 废弃 | 由 TRACE_LIST + agent 筛选取代 |
| `AGENT_LOG_NAMES` | 废弃 | 由 agents 表查询取代 |
| `AGENT_LOG_CLEAR` | 废弃 | 不再需要（持久化日志不需要手动清理） |

### 实时事件

| 事件 | 动作 | 说明 |
|------|------|------|
| `EVENT_TRACE_UPDATE` | **新增** | Trace 状态更新 |
| `EVENT_SPAN_UPDATE` | **新增** | Span 创建/完成 |
| `EVENT_SKILL_PROPOSAL` | **新增** | 新的 Skill 更新提案通知 |
| `EVENT_AGENT_ACTIVITY` | 保留 | 更新 agentLayer → role |
| `EVENT_AGENT_LOG` | 废弃 | 由 EVENT_SPAN_UPDATE 取代 |
| `EVENT_TOOL_PROGRESS` | 废弃 | 由 EVENT_SPAN_UPDATE（span_type=tool_call）取代 |

---

## 8. 前端页面规划

### 新增/重构页面

| 页面 | 路径 | 功能 |
|------|------|------|
| Skill 列表 | `/skills` | 展示所有 Skill，支持创建/搜索/筛选 |
| Skill 编辑 | `/skills/:id` | Markdown 编辑器 + 元数据配置 |
| Skill 版本历史 | `/skills/:id/versions` | 版本列表 + Diff 对比 + 回滚 |
| Skill 审核队列 | `/skill-proposals` | 待审核的 Agent 更新提案（避免与 `/skills/:id` 路由冲突） |
| Agent 列表（重构） | `/agents` | 卡片式展示，显示 Skill/Tool 绑定状态 |
| Agent 配置（重构） | `/agents/:id` | 完整配置：LLM、Skill、Tool、权限 |
| Agent 聊天室 | `/chat/:roomId` | 支持 Agent 专属聊天室（复用现有页面） |
| 日志仪表板（重构） | `/logs` | Trace 列表 + 筛选/搜索 |
| Trace 详情 | `/logs/trace/:traceId` | Span 树形展示 + 点击查看输入输出 |
| 成本分析 | `/logs/cost` | Token 趋势、Agent 排名、模型统计 |
