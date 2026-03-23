# 变更日志 - 2026-03-23

## 🐛 BUG 修复

### 聊天室功能修复
- **修复 useIpc 参数传递错误** - 数组参数现在能正确展开传递给 IPC
- **修复 useChatRooms 条件判断** - 只在参数完整时才发起请求
- **修复 useChat 条件判断** - 避免无效的历史记录请求
- **修复 ConversationsPage 参数逻辑** - 确保两个参数都存在才调用 API

### UI 交互修复
- **替换 Message 组件为原生弹窗** - 解决 Arco Design Message 在 Electron 中的兼容性问题
- 影响文件：AgentConfigPage, OnboardingPage, WorkspacesPage, AgentListPage, UserDetailPage, UsersPage, SettingsPage
- 统一使用 `alert()` 并添加 emoji 前缀（✅ 成功 / ❌ 失败）

## ✨ 新功能

### 1. 灵活的模型配置系统

#### Provider 选择器
- 执行模型支持：Claude / OpenAI / CodePlan
- 路由模型支持：CodePlan / OpenAI / Claude
- UI 中可以直接切换 Provider

#### API 格式配置
- Anthropic 原生格式（用于官方 API）
- OpenAI 兼容格式（用于代理如 HAI）
- 自动适配不同的请求格式

#### 自动降级机制
- Router 未配置 → 自动使用 Executor 配置
- Executor 未配置 → 自动使用 Router 配置
- **只需配置一个模型即可运行整个系统**

#### 配置持久化
- 配置保存到 electron-store
- 优先级：UI 配置 > 环境变量
- 支持运行时查看当前使用的模型

### 2. 增强的设置页面

#### LLM 配置
- 分组显示执行模型和路由模型
- 每个模型独立配置 Provider、API Key、Base URL、Model、API 格式
- 添加降级说明提示
- 测试连接功能显示详细信息

#### 系统状态
- 显示当前使用的 Router 和 Executor 配置
- 显示降级状态（如"未配置（将使用执行模型）"）
- 运行时间和内存使用监控

## 📁 新增文件

- `src/main/llm/ConfigResolver.ts` - 模型配置解析和降级逻辑
- `docs/model-configuration.md` - 详细的模型配置指南
- `docs/quick-start-config.md` - 快速启动配置指南

## 🔧 修改文件

### 后端
- `src/main/bootstrap.ts` - 集成 ConfigResolver，支持配置降级
- `src/main/index.ts` - 从 electron-store 加载配置
- `src/main/llm/types.ts` - 扩展 Provider 类型，添加 apiFormat 字段
- `src/main/llm/ClientFactory.ts` - 支持 openai provider
- `src/main/bridge/settingsBridge.ts` - 修复测试连接逻辑，支持 apiFormat

### 前端
- `src/renderer/hooks/useIpc.ts` - 修复数组参数展开
- `src/renderer/hooks/useChatRooms.ts` - 添加条件判断
- `src/renderer/hooks/useChat.ts` - 添加条件判断
- `src/renderer/pages/chat/ChatRoomPage.tsx` - 无需修改（已正确）
- `src/renderer/pages/conversations/ConversationsPage.tsx` - 修复参数逻辑
- `src/renderer/pages/settings/SettingsPage.tsx` - 完全重构 LLM 配置区域
- 6个页面批量替换 Message 为 alert

## 🎯 使用说明

### 最简配置（推荐新手）

只需配置一个模型：

1. 打开设置 → LLM 配置
2. 填写**执行模型**：
   - Provider: claude
   - API Key: 你的 key
   - Base URL: 你的地址
   - Model: claude-4.5-sonnet
   - API 格式: 根据你的服务选择
3. **路由模型全部留空**
4. 测试连接 → 保存 → 重启应用

系统会自动让 Router 使用 Executor 的配置！

### 高级配置（成本优化）

分别配置两个模型：

- **Executor**: Claude 3.5 Sonnet（强大，用于执行）
- **Router**: GPT-3.5-turbo（便宜，用于分类）

### 查看当前配置

设置页面 → 系统标签页 → "当前 LLM 配置"卡片

## 🔍 技术亮点

1. **零配置启动** - 只要有一个 API Key 就能运行
2. **智能降级** - 自动处理缺失配置，不会启动失败
3. **配置分离** - UI 配置独立于环境变量
4. **类型安全** - 全程 TypeScript 类型检查
5. **向后兼容** - 现有环境变量配置依然有效

## 🧪 测试状态

- ✅ 类型检查通过（只有3个预先存在的错误）
- ✅ 开发环境运行正常
- ✅ HMR 热更新工作正常
- ✅ 设置保存功能验证通过（从日志可见）
- ✅ 测试连接功能工作正常
- ✅ 聊天室功能正常（用户已成功发送消息）

所有功能现已在你的开发环境中运行！🎉
