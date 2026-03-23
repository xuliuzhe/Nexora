# 模型配置指南

## 概述

Nexora 使用**双 LLM 架构**，包含两个模型角色：

1. **Router（路由模型）** - 用于意图分类，决定使用哪个 Agent
2. **Executor（执行模型）** - 用于实际任务执行和对话生成

## 配置方式

### 方式一：UI 配置（推荐）

1. 打开应用，进入 **设置** 页面
2. 在 **LLM 配置** 标签页中：
   - 配置执行模型（必填）
   - 配置路由模型（可选）
3. 点击 **测试连接** 验证配置
4. 点击 **保存配置**
5. **重启应用**生效

### 方式二：环境变量配置

在启动应用前设置环境变量：

```bash
# 执行模型（必填）
export NEXORA_EXECUTOR_PROVIDER=claude
export NEXORA_EXECUTOR_API_KEYS=sk-ant-xxx
export NEXORA_EXECUTOR_BASE_URL=https://api.anthropic.com
export NEXORA_EXECUTOR_MODEL=claude-3-5-sonnet-20241022

# 路由模型（可选）
export NEXORA_ROUTER_PROVIDER=codeplan
export NEXORA_ROUTER_API_KEYS=your-key
export NEXORA_ROUTER_BASE_URL=http://localhost:8080
export NEXORA_ROUTER_MODEL=gpt-3.5-turbo
```

**注意**：UI 配置的优先级高于环境变量。

## 自动降级机制

系统会自动处理配置缺失的情况：

### Router 降级
- 如果 Router 未配置 API Key → 自动使用 Executor 配置
- 这样即使只配置一个模型，系统也能正常工作

### Executor 降级
- 如果 Executor 未配置 API Key → 尝试使用 Router 配置
- 如果两者都没配置 → 使用占位符配置（会失败，需要用户配置）

### 降级示例

**场景 1：只配置 Claude**
```
配置: Executor = Claude, Router = 空
结果: Router 和 Executor 都使用 Claude
```

**场景 2：只配置 CodePlan**
```
配置: Executor = 空, Router = CodePlan
结果: Router 和 Executor 都使用 CodePlan
```

**场景 3：分别配置**
```
配置: Executor = Claude, Router = CodePlan
结果: Router 使用 CodePlan, Executor 使用 Claude (最佳配置)
```

## 支持的 Provider

### Anthropic Claude
- Provider: `claude`
- API 格式: `claude` (原生格式)
- 默认 Base URL: `https://api.anthropic.com`
- 推荐模型: `claude-3-5-sonnet-20241022`, `claude-4.5-sonnet`

### OpenAI
- Provider: `openai`
- API 格式: `openai` (兼容格式)
- 默认 Base URL: `https://api.openai.com`
- 推荐模型: `gpt-4o`, `gpt-4o-mini`, `gpt-3.5-turbo`

### CodePlan（兼容 OpenAI 格式）
- Provider: `codeplan`
- API 格式: `openai` (兼容格式)
- 默认 Base URL: `http://localhost:8080`
- 推荐模型: `gpt-3.5-turbo`, `gpt-4o-mini`

### 第三方代理（如 HAI）
- 可以使用 `openai` 或 `claude` provider
- 根据代理的 API 格式选择对应的 `apiFormat`
- 填写代理提供的 Base URL 和 API Key

## API 格式说明

### OpenAI 兼容格式 (`openai`)
适用于：
- OpenAI 官方 API
- 大部分第三方代理（HAI、OneAPI 等）
- CodePlan 等兼容服务

请求格式：
```
POST /v1/chat/completions
Authorization: Bearer {api_key}
```

### Anthropic 原生格式 (`claude`)
适用于：
- Anthropic 官方 API
- 支持 Anthropic 原生格式的代理

请求格式：
```
POST /v1/messages
x-api-key: {api_key}
anthropic-version: 2023-06-01
```

## 推荐配置

### 开发/测试环境
```
Executor: Claude (通过代理) + openai 格式
Router: 留空（自动降级使用 Executor）
```
优点：单一配置，简单便捷

### 生产环境
```
Executor: Claude 3.5 Sonnet (强大、准确)
Router: GPT-3.5-turbo 或 GPT-4o-mini (快速、便宜)
```
优点：成本优化，路由用便宜模型，执行用强大模型

### 成本敏感环境
```
Executor: GPT-4o-mini (便宜且性能不错)
Router: 留空（降级使用 Executor）
```
优点：低成本运行

## 故障排查

### 问题：连接超时
- 检查 Base URL 是否正确
- 检查网络是否能访问该地址
- 尝试增加超时时间（当前 15 秒）

### 问题：API Key 无效
- 确认 API Key 格式正确
- 检查是否过期或额度用尽
- 使用测试连接功能验证

### 问题：响应格式异常
- 检查 API 格式选择是否匹配实际服务
- Claude 原生 API 应选择 `claude` 格式
- 大部分代理应选择 `openai` 格式

### 问题：模型不存在
- 确认模型名称拼写正确
- 检查你的账号是否有该模型的访问权限
- 查看服务商文档确认可用模型列表

## 日志查看

应用启动时会在日志中显示：
```
Loading LLM config (before resolution)
Resolved model configuration
```

可以通过日志确认实际使用的配置和降级情况。
