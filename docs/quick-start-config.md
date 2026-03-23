# 快速启动指南

## 最简配置（单一模型）

如果你只有一个 API Key，配置一次即可，系统会自动降级：

### 只有 Claude API
```bash
# 配置执行模型
Executor Provider: claude
Executor API Key: sk-ant-xxx
Executor Base URL: https://api.anthropic.com
Executor Model: claude-3-5-sonnet-20241022
API 格式: Anthropic 原生格式

# 路由模型留空
Router API Key: (留空)

# 结果：Router 会自动使用 Claude 配置
```

### 只有代理 API（HAI 等）
```bash
# 配置执行模型
Executor Provider: claude
Executor API Key: your-proxy-key
Executor Base URL: http://localhost:6655
Executor Model: claude-4.5-sonnet
API 格式: OpenAI 兼容格式

# 路由模型留空
Router API Key: (留空)

# 结果：Router 会自动使用代理配置
```

## 推荐配置（双模型）

如果你有两个 API Key，建议分别配置以优化成本：

### 方案 1：Claude + GPT-3.5
```bash
# 执行模型：使用 Claude（强大）
Executor Provider: claude
Executor API Key: sk-ant-xxx
Executor Model: claude-3-5-sonnet-20241022

# 路由模型：使用 GPT-3.5（便宜）
Router Provider: openai
Router API Key: sk-xxx
Router Base URL: https://api.openai.com
Router Model: gpt-3.5-turbo
API 格式: OpenAI 兼容格式
```

### 方案 2：Claude + Claude（通过代理）
```bash
# 执行模型和路由模型都用 Claude
# 只需配置一次，Router 会自动降级
Executor Provider: claude
Executor API Key: your-key
Executor Base URL: http://localhost:6655
Executor Model: claude-4.5-sonnet
API 格式: OpenAI 兼容格式
```

## 配置步骤

1. **打开设置页面**
   - 启动应用
   - 点击左侧菜单的"设置"

2. **填写配置**
   - 在"LLM 配置"标签页填写信息
   - 至少填写执行模型的配置

3. **测试连接**
   - 点击"测试连接"按钮
   - 确认看到"✅ 测试成功"

4. **保存并重启**
   - 点击右上角"保存设置"
   - 重启应用使配置生效

## 常见问题

### Q: 我只有一个 API Key，怎么办？
A: 只配置执行模型，路由模型会自动降级使用同一个。

### Q: 我配置了但连接失败？
A: 检查：
- API Key 是否正确
- Base URL 是否能访问
- API 格式选择是否匹配（原生 API 用对应格式，代理一般用 OpenAI 兼容）

### Q: 什么时候需要配置两个模型？
A: 如果你想优化成本，可以：
- Router 用便宜快速的模型（GPT-3.5）
- Executor 用强大的模型（Claude）

### Q: 配置后没生效？
A: 配置保存后需要**重启应用**才能生效。

## 验证配置

在"系统"标签页可以看到当前使用的模型：
- 执行模型：显示 provider - model
- 路由模型：显示 provider - model（或"未配置"）

如果看到"未配置（将使用执行模型）"，说明自动降级正常工作。
