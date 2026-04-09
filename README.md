# Nexora 灵枢

> 个人 AI 工作站：越用越聪明、越用越便宜

Nexora 是一个**能力沉淀型 AI 工作站**，通过对话驱动完成各类任务，并将贵模型解决的新问题自动沉淀为工作流/脚本，让系统越用越便宜、越用越智能。

**版本**: v0.3.0 (Channel + Agent + 飞书集成)

## 为什么选择 Nexora？

- 🧠 **智能成本优化**: 日常任务用便宜模型，复杂问题自动升级贵模型，失败自动降级
- 📦 **能力沉淀机制**: 贵模型的解决方案可沉淀为确定性工作流，后续使用成本趋近于零
- 💾 **零数据库依赖**: 纯文件存储，JSONL + Markdown + YAML，方便备份和版本管理
- 🎯 **多 Agent 协作**: 数据驱动的 Agent 定义，支持 Agent 间调用和嵌套执行
- 📁 **项目沙箱**: 每个 Channel 可绑定项目目录，Agent 文件操作受限于该目录
- 💬 **飞书集成**: 通过飞书机器人双向同步消息，在飞书中 @机器人 即可触发 Agent

## 核心架构

### Channel + Agent 模式

```
飞书群 ←→ 飞书机器人 ←→ Nexora Channel ←→ 多个 Agents
                              │
                              └→ 绑定项目目录 (projectDir)
```

- **Channel**: 对话频道，可绑定项目目录和飞书群
- **Agent**: 专业角色（PM、程序员、测试等），在 Channel 内协作
- **项目沙箱**: Agent 只能操作绑定的项目目录内的文件

### 双执行路径

1. **QueryEngine (自由任务)**: LLM 驱动的工具循环，适合探索性任务
2. **WorkflowExecutor (流程任务)**: 确定性步骤序列，适合重复性任务

### 三级记忆

- **global**: 全局通用知识，所有 Agent 可见
- **project**: 项目级记忆，当前项目 Agent 可见
- **own**: Agent 私有记忆，仅自己可见

## 快速开始

### 前置要求

- [Bun](https://bun.sh) >= 1.0
- Node.js >= 18
- [lark-cli](https://github.com/larksuite/cli) (可选，飞书集成需要)

### 安装

```bash
# 1. 克隆仓库
git clone https://github.wdf.sap.corp/ShanghaiMatrix/Nexora.git
cd Nexora

# 2. 安装依赖
bun install

# 3. 配置 LLM
cp .nexora/settings.json.example .nexora/settings.json
# 编辑 .nexora/settings.json 填入你的 API Key
```

### 配置 LLM

编辑 `.nexora/settings.json`:

```json
{
  "llm": {
    "cheap": {
      "provider": "anthropic",
      "model": "claude-haiku-4-5",
      "apiKey": "your-api-key-here"
    },
    "expensive": {
      "provider": "anthropic",
      "model": "claude-sonnet-4-5",
      "apiKey": "your-api-key-here"
    }
  }
}
```

### 启动服务

```bash
# 启动后端 (端口 3000)
bun run dev

# 启动前端 (端口 5173，新开终端)
bun run dev:web
```

访问 http://localhost:5173 开始使用。

## 飞书集成

### 1. 安装 lark-cli

```bash
# 安装 CLI
npm install -g @larksuite/cli

# 安装 Skills（必需）
npx skills add larksuite/cli -y -g
```

### 2. 配置飞书应用

```bash
# 初始化配置（会引导创建飞书应用）
lark-cli config init

# 登录授权
lark-cli auth login --recommend
```

### 3. 飞书开放平台配置

1. 进入 [飞书开放平台](https://open.feishu.cn/)
2. 选择你的应用 → 事件订阅
3. 订阅方式选择 **「使用长连接接收事件」**
4. 添加事件: `im.message.receive_v1`
5. 开通权限: `im:message:receive_as_bot`

### 4. 绑定 Channel

1. 在 Nexora 前端创建或编辑 Channel
2. 填入飞书群 ID（在群设置 → 群管理中获取，格式如 `oc_xxxxxxxx`）
3. 保存后重启 Nexora 服务

### 5. 使用

- 在飞书群中 @机器人 发送消息
- 消息会进入对应的 Nexora Channel
- Channel 中的 Agents 处理后，回复会自动推送到飞书群

## 项目绑定

每个 Channel 可以绑定一个项目目录：

1. 在 Channel 设置中填入项目路径（如 `/path/to/myproject`）
2. Agent 的文件操作（读、写、bash）将被限制在该目录内
3. 如果项目目录下有 `PROJECT.md` 或 `CLAUDE.md`，会自动注入到 Agent 上下文

**安全边界**:
- ✅ 允许: 读写项目目录内的文件
- ❌ 禁止: 访问项目目录外的任何文件

## 项目结构

```
packages/
├── server/src/          # 后端服务
│   ├── services/        #   AgentExecutor + ChannelService
│   ├── feishu/          #   飞书集成 (listener + sender)
│   ├── storage/         #   JSONL 文件存储
│   ├── memory/          #   三级记忆系统
│   └── routes/          #   HTTP API
├── web/src/             # 前端 SPA
└── shared/src/          # 共享类型 + Zod Schema

agents/                  # Agent YAML 定义
data/                    # 运行时数据
.nexora/                 # 配置文件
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

## 部署

### 生产环境启动

```bash
# 构建
bun run build

# 启动（生产模式）
NODE_ENV=production bun run packages/server/src/index.ts
```

### 环境变量

| 变量 | 说明 | 默认值 |
|-----|------|-------|
| `PORT` | 服务端口 | 3000 |
| `NEXORA_DATA_DIR` | 数据目录 | ./data |
| `NEXORA_CHEAP_API_KEY` | 便宜模型 API Key | - |
| `NEXORA_EXPENSIVE_API_KEY` | 贵模型 API Key | - |

## 常见问题

### Q: 飞书消息没有同步？

A: 检查以下几点：
1. lark-cli 是否已配置并登录 (`lark-cli auth status`)
2. 飞书应用是否开启了长连接事件订阅
3. 是否在群里 @了机器人（群聊需要 @机器人才触发）
4. Channel 是否正确绑定了 chatId

### Q: Agent 无法访问文件？

A: 如果 Channel 绑定了 projectDir，Agent 只能访问该目录内的文件。检查：
1. 文件路径是否在 projectDir 内
2. projectDir 路径是否正确

### Q: 如何添加新 Agent？

A: 创建 `agents/<name>.yaml`:

```yaml
name: my_agent
displayName: 我的 Agent
description: Agent 描述
model: cheap
tools: [Read, Edit, Write, Bash, Glob, Grep]
```

重启服务自动加载。

## 许可

MIT License
