# Phase 8: 启动编排 + 部署 + 运维

## Chunk 8: 优雅关闭 + 健康检查 + Mac Mini 部署

> **架构师建议：** 优雅关闭、结构化日志、健康检查
> **产品经理建议：** 部署在 Mac Mini 上，开机自启

---

### Task 8.1: 启动流程编排

**Files:**
- Create: `src/main/bootstrap.ts`
- Create: `src/main/shutdown.ts`
- Create: `src/main/server/healthCheck.ts`
- Modify: `src/main/index.ts`

- [ ] **Step 1: 实现 bootstrap**

```typescript
// src/main/bootstrap.ts
import { createDatabase } from './database/connection'
import { runMigrations } from './database/migrations'
import { createUserRepo } from './database/repositories/userRepo'
import { createUserChannelRepo } from './database/repositories/userChannelRepo'
import { createMemoryRepo } from './database/repositories/memoryRepo'
import { createAgentConfigRepo } from './database/repositories/agentConfigRepo'
import { createTaskLogRepo } from './database/repositories/taskLogRepo'
import { createConversationRepo } from './database/repositories/conversationRepo'
import { createMessageRepo } from './database/repositories/messageRepo'
import { createDualClients } from './llm/ClientFactory'
import { CostTracker } from './llm/CostTracker'
import { ChannelManager } from './channel/ChannelManager'
import { SessionManager } from './channel/SessionManager'
import { FeishuPlugin } from './channel/plugins/feishu/FeishuPlugin'
import { CoordinatorAgent } from './agent/CoordinatorAgent'
import { CodingAgent } from './agent/builtin/CodingAgent'
import { ResearchAgent } from './agent/builtin/ResearchAgent'
import { FileAgent } from './agent/builtin/FileAgent'
import { SummaryAgent } from './agent/builtin/SummaryAgent'
import { BUILTIN_TEMPLATES } from './agent/templates/builtinTemplates'
import { LongTermMemory } from './memory/LongTermMemory'
import { ShortTermMemory } from './memory/ShortTermMemory'
import { MemoryRetriever } from './memory/MemoryRetriever'
import { MemorySummarizer } from './memory/MemorySummarizer'
import { registerAllBridges } from './bridge'
import { createChildLogger } from './logger'

const log = createChildLogger('bootstrap')

export interface AppConfig {
  dbPath: string
  llm: {
    router: { provider: 'codeplan'; apiKeys: string[]; baseUrl: string; defaultModel: string }
    executor: { provider: 'claude'; apiKeys: string[]; baseUrl: string; defaultModel: string }
  }
  channels: Array<{ name: string; enabled: boolean; config: Record<string, unknown> }>
}

export async function bootstrap(config: AppConfig) {
  log.info('Starting Nexora (灵枢)...')

  // 1. 数据库
  const db = createDatabase(config.dbPath)
  runMigrations(db)
  const repos = {
    user: createUserRepo(db),
    userChannel: createUserChannelRepo(db),
    conversation: createConversationRepo(db),
    message: createMessageRepo(db),
    memory: createMemoryRepo(db),
    agentConfig: createAgentConfigRepo(db),
    taskLog: createTaskLogRepo(db)
  }
  log.info('Database initialized')

  // 2. LLM 客户端（双客户端: 便宜路由 + 强执行）
  const { routerClient, executorClient } = createDualClients(config.llm)
  const costTracker = new CostTracker(repos.taskLog)
  log.info('LLM clients created')

  // 3. 记忆系统工厂
  const memoryRetrieverFactory = (userId: string) => {
    const longTerm = new LongTermMemory(repos.memory)
    const shortTerm = new ShortTermMemory()
    return new MemoryRetriever(shortTerm, longTerm)
  }
  const memorySummarizerFactory = () => new MemorySummarizer(routerClient)
  const longTermMemoryFactory = (userId: string) => new LongTermMemory(repos.memory)

  // 4. Coordinator 工厂
  const coordinatorFactory = (userId: string) => {
    const coordinator = new CoordinatorAgent(userId, routerClient, executorClient)
    // 注册预设 Agent
    coordinator.registry.register(new CodingAgent(coordinator.bus))
    coordinator.registry.register(new ResearchAgent(coordinator.bus))
    coordinator.registry.register(new FileAgent(coordinator.bus))
    coordinator.registry.register(new SummaryAgent(coordinator.bus))
    // 注册模板
    for (const template of BUILTIN_TEMPLATES) {
      coordinator.registry.registerTemplate(template)
    }
    // 注册用户自定义 Agent
    const customConfigs = repos.agentConfig.getByUserId(userId)
    for (const conf of customConfigs) {
      // 动态创建 SubAgent...
    }
    coordinator.refreshClassifier()
    return coordinator
  }

  // 5. Channel 系统
  const sessionManager = new SessionManager(repos.userChannel, coordinatorFactory)
  const channelManager = new ChannelManager(
    sessionManager, memoryRetrieverFactory,
    memorySummarizerFactory, longTermMemoryFactory
  )
  channelManager.registerPlugin(new FeishuPlugin())
  // 后续: channelManager.registerPlugin(new TelegramPlugin())

  // 6. 启动渠道
  await channelManager.startAll(config.channels)
  log.info('Channels started')

  // 7. IPC Bridge
  registerAllBridges({
    ...repos, sessionManager, channelManager, costTracker
  })
  log.info('IPC bridges registered')

  log.info('Nexora started successfully')

  return { db, channelManager, sessionManager, repos }
}
```

- [ ] **Step 2: 实现优雅关闭（架构师建议）**

```typescript
// src/main/shutdown.ts
import type Database from 'better-sqlite3'
import type { ChannelManager } from './channel/ChannelManager'
import type { SessionManager } from './channel/SessionManager'
import { createChildLogger } from './logger'

const log = createChildLogger('shutdown')

export function registerGracefulShutdown(deps: {
  db: Database.Database
  channelManager: ChannelManager
  sessionManager: SessionManager
  workerPool?: WorkerPool  // Phase 6 混合执行
}) {
  const shutdown = async (signal: string) => {
    log.info({ signal }, 'Graceful shutdown initiated')

    // 1. 停止接收新消息
    await deps.channelManager.stopAll()
    log.info('Channels stopped')

    // 2. 等待活跃任务完成（最多 30s）
    deps.sessionManager.disposeAll()
    log.info('Sessions disposed')

    // 3. 关闭 Worker 线程池
    if (deps.workerPool) {
      await deps.workerPool.dispose()
      log.info('WorkerPool disposed')
    }

    // 4. 关闭数据库
    deps.db.close()
    log.info('Database closed')

    log.info('Shutdown complete')
    process.exit(0)
  }

  process.on('SIGTERM', () => shutdown('SIGTERM'))
  process.on('SIGINT', () => shutdown('SIGINT'))
}
```

- [ ] **Step 3: 实现健康检查端点（架构师建议）**

```typescript
// src/main/server/healthCheck.ts
import express from 'express'
import type { ChannelManager } from '../channel/ChannelManager'
import type { SessionManager } from '../channel/SessionManager'

export function createHealthCheckServer(deps: {
  channelManager: ChannelManager
  sessionManager: SessionManager
  port?: number
}) {
  const app = express()
  const port = deps.port ?? 19820

  app.get('/health', (req, res) => {
    res.json({
      status: 'ok',
      uptime: process.uptime(),
      memory: process.memoryUsage(),
      activeSessions: deps.sessionManager.getActiveCount(),
      channels: deps.channelManager.getStatus(),
      timestamp: new Date().toISOString()
    })
  })

  app.listen(port, () => {
    // Health check server ready
  })

  return app
}
```

- [ ] **Step 4: 集成到主入口**

```typescript
// src/main/index.ts
import { bootstrap } from './bootstrap'
import { registerGracefulShutdown } from './shutdown'
import { createHealthCheckServer } from './server/healthCheck'

async function main() {
  const config = loadConfig()  // 从 electron-store 或 JSON 加载
  const { db, channelManager, sessionManager } = await bootstrap(config)

  registerGracefulShutdown({ db, channelManager, sessionManager })
  createHealthCheckServer({ channelManager, sessionManager })
}
```

- [ ] **Step 5: 集成测试**

```bash
# 手动测试启动流程
npx electron-vite dev
```

- [ ] **Step 6: Commit**

```bash
git add -A
git commit -m "feat: bootstrap + graceful shutdown + health check server"
```

---

### Task 8.2: Mac Mini 部署

- [ ] **Step 1: 配置 electron-builder**

```yaml
# electron-builder.yml
appId: com.nexora.app
productName: Nexora
mac:
  target: dmg
  category: public.app-category.developer-tools
  icon: resources/icon.icns
```

- [ ] **Step 2: 构建**

```bash
npm run build
```

- [ ] **Step 3: 配置开机自启（macOS LaunchAgent）**

```xml
<!-- ~/Library/LaunchAgents/com.nexora.plist -->
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "...">
<plist version="1.0">
<dict>
    <key>Label</key>
    <string>com.nexora</string>
    <key>ProgramArguments</key>
    <array>
        <string>/Applications/Nexora.app/Contents/MacOS/Nexora</string>
    </array>
    <key>RunAtLoad</key>
    <true/>
    <key>KeepAlive</key>
    <true/>
</dict>
</plist>
```

```bash
launchctl load ~/Library/LaunchAgents/com.nexora.plist
```

- [ ] **Step 4: 验证部署**

```bash
# 1. 健康检查
curl http://localhost:19820/health

# 2. 飞书 Bot 发送测试消息
# 3. Dashboard UI 访问确认
```

- [ ] **Step 5: Commit**

```bash
git add -A
git commit -m "feat: mac mini deployment - electron-builder + launchagent"
```

---

## 项目完成清单

### MVP (Phase 1-5)
- [ ] SQLite + FTS5 数据库
- [ ] Claude 网关 + CodePlan 双 LLM 客户端
- [ ] IntentClassifier 快速通道 + 单 Agent 执行
- [ ] 记忆系统（FTS5 全文检索 + LLM 自动总结）
- [ ] 飞书 Bot（进度卡片 + slash 命令 + 超时处理）
- [ ] 可扩展 Channel 插件架构

### 迭代 1 (Phase 6-7)
- [ ] 多 Agent 协作（TaskDispatcher + 拓扑排序执行）
- [ ] Worker 线程池（混合执行：轻活主线程 / 重活 Worker Thread）
- [ ] Dashboard UI（SWR + 事件推送 + 8 个管理页面）
- [ ] Onboarding 引导流程
- [ ] 通知系统
- [ ] 执行时间线可视化

### 迭代 2 (Phase 8)
- [ ] 启动编排 + 优雅关闭
- [ ] 健康检查端点
- [ ] Mac Mini 部署 + 开机自启
- [ ] 结构化日志（pino）

### 后续可选
- [ ] OpenClaw 作为 CodingAgent 后端
- [ ] Telegram / 钉钉 / WebUI 渠道插件
- [ ] Agent 审批机制（危险操作确认）
- [ ] 更精准的成本控制（按用户/Agent 预算）
