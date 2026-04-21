# Agents 目录

这个目录用于存放自定义的 Agent 定义。

## 目录结构

每个 Agent 是一个独立的子目录：

```
agents/
├── my-agent/
│   ├── agent.yaml       # Agent 配置（必需）
│   ├── AGENT.md         # 角色指令（必需）
│   └── memory/
│       └── MEMORY.md    # Agent 个人记忆（可选）
```

## 创建新 Agent

### 方式 1：通过前端创建

1. 访问 http://localhost:5173
2. 点击侧边栏 **Agents** 旁的 `+` 按钮
3. 填写表单并提交
4. 系统会自动创建目录和文件

### 方式 2：手动创建

1. 创建目录：`mkdir agents/my-agent`
2. 创建 `agent.yaml`：

```yaml
name: my_agent
displayName: 我的 Agent
description: Agent 的简短描述
model: cheap  # cheap | standard | expensive
tools:
  - Read
  - Edit
  - Write
  - Bash
  - Glob
  - Grep
skills: []
```

3. 创建 `AGENT.md`：

```markdown
你是一个专业的助手，负责...

## 工作流程

1. 步骤一
2. 步骤二

## 注意事项

- 注意点一
- 注意点二
```

4. 重启服务：访问 http://localhost:5173/settings 点击"重启服务"

## 示例 Agent

参考 [EXAMPLES.md](./EXAMPLES.md) 查看完整的 Agent 示例。

## 注意事项

- Agent 目录名应使用小写字母、数字、连字符和下划线
- `name` 字段是内部标识符，建议使用英文
- `displayName` 是显示名称，可以使用中文
- `AGENT.md` 会被注入到 Agent 的 system prompt 中
- 更改 Agent 配置后需要重启服务才能生效
