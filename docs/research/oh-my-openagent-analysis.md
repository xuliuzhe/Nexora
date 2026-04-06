# oh-my-openagent 深度研究报告

> 研究目标：为 Nexora v3 的 Agent 治理体系提供参考架构
> 项目地址：https://github.com/code-yeongyu/oh-my-openagent
> 研究时间：2026-04-06

---

## 一、项目定位

oh-my-openagent 是一个 Claude Code / OpenCode 插件，管理 11 个 AI Agent 的执行、工具循环、约束和失败恢复。核心是 Sisyphus 编排器 + 专业 Agent 组合。

## 二、对 Nexora 最有价值的 7 个设计模式

### 1. Intent Gate — 意图分层（我们最急需的）

**问题**：Nexora 的 agent 收到"你好能回复吗"也去 read_file 跑 10 轮工具。

**oh-my-openagent 的做法**：每条消息先过 Intent Gate，分 6 类：
- research/understanding → 不给工具，直接回答
- implementation → 给工具，高 token
- investigation → 给搜索工具，不给写工具
- evaluation → 提案后等确认
- fix → 最小修复
- open-ended → 先评估再提案

**关键规则**：Turn-Local Intent Reset — 仅从当前消息分类，不从历史携带。

**Nexora 可借鉴**：在 `executeAgentCore` 之前加意图分类，决定是否给工具、给哪些工具、token 上限多少。

### 2. 分层 Token 治理 — 5 层渐进恢复

**问题**：Nexora 的 `max_tokens` 截断后带残缺 `tool_use` 导致 400，死循环到 timeout。

**oh-my-openagent 的 5 层策略**：

| 层 | 策略 | 触发条件 |
|----|------|---------|
| 1 | 空内容修复 | 消息中有空文本块 |
| 2 | 工具去重 | 相同签名的工具调用只保留最后一次 |
| 3 | 激进截断 | currentTokens > maxTokens，按输出大小贪心删到 50% |
| 4 | LLM 汇总压缩 | 截断不够，调 LLM 做摘要 |
| 5 | 超时放弃 | 2 分钟总超时，最多重试 2 次 |

**预防性压缩**：token 用到 78% 时主动压缩，不等报错。

**Nexora 可借鉴**：
- 每个 Agent 设独立 maxTokens（聊天 4K，任务 16K）
- 工具输出去重（同一文件多次 read 只保留最后一次）
- 截断时只保留 text blocks，丢弃不完整 tool_use

### 3. 工具白名单 per Agent — 精确控制

**问题**：Nexora 所有 agent 共享同一套工具（read_file/write_file/run_command/list_directory）。

**oh-my-openagent 的做法**：
- 26 个工具按优先级排序，超限时从低优先级删除
- 每个 Agent 有独立工具集（Explore 只有 grep/glob，Oracle 只读不写）
- Skill 通过 `allowed-tools` 精确限制场景可用工具

**Nexora 可借鉴**：
- 聊天模式：不给工具
- 任务模式：按 agent 角色给工具（architect 没有 write_file）
- 审查模式：只给 read_file + run_command

### 4. Ralph Loop — 验证/修复循环

**问题**：Nexora 的 agent 说"开始修改"就截断了，没有验证机制。

**oh-my-openagent 的做法**：
- 默认最多 100 次迭代
- 通过 transcript + API 双重检测"DONE"关键词
- UltraWork 模式：完成后还要 Oracle agent 验证
- **失败 3 次自动停止 + revert + 上报**

**Nexora 可借鉴**：任务完成后加验证步骤（至少跑 typecheck），失败计数器达阈值自动停止。

### 5. 写文件保护 — Read Before Write

**问题**：Agent 可能凭空 write_file 覆盖已有文件。

**oh-my-openagent 的做法**：Write Existing File Guard — agent 必须先 read 过文件才能 write，否则强制报错 "File already exists. Use edit tool instead."

**Nexora 可借鉴**：在 `executeTool` 中加检查，write_file 前验证该 session 是否 read 过目标文件。

### 6. 委托系统 — 同步/异步 × Category/Agent

**问题**：Nexora 的任务只有一种执行模式（异步触发 agent）。

**oh-my-openagent 的 4 种正交路径**：

| 路径 | 触发 | 用途 |
|------|------|------|
| 新建同步 | category + background=false | 快速任务 |
| 新建异步 | category + background=true | 长时间任务 |
| 继续同步 | session_id + background=false | follow-up 修复 |
| 继续异步 | session_id + background=true | 后台继续 |

**关键**：session_id 保持上下文连续性，子 agent 知道之前做了什么。

### 7. Anti-Pattern 强制规则

**oh-my-openagent 的硬性禁令**：
- `as any` / `@ts-ignore` — 绝不允许
- 委派探索后禁止手动搜索同一主题（Anti-Duplication）
- 不 polling 后台任务（等通知）
- 失败后不随机调试（shotgun debugging）
- 没有 Oracle 结果就不交付最终答案

## 三、52 个 Hook 生命周期

### 执行流程

```
用户消息 → chat.message hook
  → chat.params hook（调整 temperature/maxTokens/reasoningEffort）
  → LLM 调用
  → tool.execute.before hook
    ├─ write-existing-file-guard：检查读权限
    ├─ comment-checker：保存文件快照
    ├─ rules-injector：注入项目规则
    └─ bash-file-read-guard：防止 cat 读文件
  → 工具执行
  → tool.execute.after hook
    ├─ comment-checker：检测 AI 生成注释
    ├─ json-error-recovery：JSON 失败自动修复
    ├─ tool-output-truncator：截断过长输出
    └─ context-window-monitor：70% 阈值警告
  → messages.transform hook（注入上下文/验证）
  → LLM 继续循环
  → session.idle 事件
    ├─ ralph-loop：检测完成关键词
    ├─ todo-continuation-enforcer：未完成任务续行
    └─ preemptive-compaction：78% token 主动压缩
```

### 对 Nexora 最值得实现的 Hook

| Hook | 优先级 | 原因 |
|------|--------|------|
| 意图分类 | P0 | 解决"简单聊天跑工具"的核心问题 |
| 工具输出去重 | P0 | 解决上下文爆炸导致的 max_tokens 死循环 |
| 失败计数器 | P0 | 解决无限重试问题 |
| Write Guard | P1 | 防止 agent 覆盖文件 |
| 上下文监控 | P1 | 预防性压缩，不等报错 |
| JSON 错误恢复 | P2 | 工具调用失败自动修复 |

## 四、Prompt 工程核心模式

### Sisyphus 编排器

- **Phase 0**：Intent Gate（意图分类，每条消息必须执行）
- **Phase 1**：Complexity Classification（trivial/explicit/exploratory/open-ended/ambiguous）
- **Phase 2**：Delegation Check（有专业 agent → 委派，否则自己做）
- **Phase 2C**：Failure Recovery（3 次失败 → STOP → REVERT → DOCUMENT → Oracle → Ask User）

### 模型特定适配

| 模型 | 特殊处理 |
|------|---------|
| Claude | XML 标签 + Extended Thinking，详细上下文 |
| GPT-5.4 | 紧凑 8 块结构，reasoning_effort=medium |
| Gemini | 强制工具调用覆盖（Gemini 倾向跳过工具）+ 强制委派 + 强制验证 |

### 核心 Anti-Pattern（写入 system prompt）

```
NEVER:
- 在不读文件的情况下回答代码问题
- 声称任务完成但没跑验证
- 在聊天中贴大段代码（用工具改文件）
- 跳过委派因为"我自己做更快"
- 委派探索后自己搜索同一主题
- 连续失败后继续随机修改
```

## 五、Task 系统设计

### 存储

- 每个 Task 独立 JSON 文件（`T-{uuid}.json`）
- 文件锁保证并发安全（30 秒超时）
- 依赖通过 `blockedBy` 数组显式声明

### Boulder 系统（计划追踪）

- 维护 `.sisyphus/boulder.json`
- 记录所有参与会话 + 任务绑定
- 支持中断恢复（会话来源标记 direct/appended）
- 顶级任务从 markdown 计划文件解析

### Category 系统

- quick → haiku（快速任务）
- visual-engineering → gemini-pro（前端 UI）
- ultrabrain → opus（复杂推理）
- 不稳定模型（Gemini）即使请求同步也强制后台执行

## 六、对 Nexora 下一步的建议

### 立即可做（解决当前 bug）

1. **意图分类**：`handleMessage` 中加 `classifyIntent(content, mentions)`，简单聊天不给工具
2. **失败计数器**：`runWithTools` 中 `max_tokens` 连续 3 次就停止，不续写
3. **工具去重**：记录已执行的工具签名，相同的跳过

### 短期改进

4. **工具白名单**：按 agent 角色 + 任务类型动态选择工具集
5. **Write Guard**：write_file 前检查是否 read 过
6. **上下文监控**：token 用量超 70% 时截断旧工具输出

### 中期架构

7. **Hook 系统**：tool.execute.before / after 钩子，支持插件式扩展
8. **Session 连续性**：task 完成后的 follow-up 能复用上下文
9. **验证循环**：任务完成后自动 typecheck/test，失败则修复
