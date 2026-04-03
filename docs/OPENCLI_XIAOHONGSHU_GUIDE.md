# OpenCLI 小红书功能集成指南

## 概述

已为 Nexora 项目集成 OpenCLI 小红书搜索功能，Research Agent 现在可以通过脚本系统访问小红书内容。

## 已完成的工作

### 1. 创建脚本文件

在 `agents/research/scripts/` 目录下创建了以下脚本：

#### xiaohongshu_search.js - 小红书搜索
- **功能**: 搜索小红书笔记、用户、话题
- **参数**:
  - keyword (必填): 搜索关键词
  - limit (可选): 结果数量，默认 10
  - type (可选): 搜索类型
- **关键词**: 小红书、xiaohongshu、搜索小红书、红书搜索等 13 个关键词
- **超时**: 60 秒

#### xiaohongshu_user.js - 用户信息查询
- **功能**: 获取小红书用户详细信息
- **参数**: userId (必填)
- **关键词**: 小红书用户、用户信息、博主信息等

#### xiaohongshu_feed.js - 信息流
- **功能**: 获取小红书个人推荐内容
- **参数**: limit (可选)，默认 20
- **关键词**: 小红书首页、推荐、动态等

### 2. 文档

- `agents/research/scripts/README.md`: 完整的使用指南
- `agents/research/profile.md`: Research Agent 配置文件

## 前置要求

### 1. 安装 OpenCLI

```bash
npm install -g @jackwener/opencli
```

### 2. 安装 Browser Bridge 扩展

1. 下载扩展
   - 访问: https://github.com/jackwener/opencli/releases
   - 下载最新的 `opencli-extension.zip`

2. 安装到 Chrome
   - 打开 Chrome: `chrome://extensions`
   - 启用右上角的 **开发者模式**
   - 点击 **加载已解压的扩展程序**
   - 选择解压后的文件夹

### 3. 登录小红书

在 Chrome 中打开 https://xiaohongshu.com 并登录

### 4. 验证安装

```bash
opencli doctor                    # 诊断连接状态
opencli list | grep xiaohongshu   # 查看可用命令
opencli xiaohongshu search "测试" --limit 3  # 测试搜索
```

## 使用方式

### 通过 Nexora Agent

用户可以用自然语言触发脚本：

**示例 1: 搜索内容**
```
用户: "搜索小红书上关于美食的笔记"
系统:
1. ScriptMatcher 匹配到 xiaohongshu_search 脚本
2. LLM 提取参数: { keyword: "美食" }
3. ScriptExecutor 执行脚本
4. 返回搜索结果
```

**示例 2: 查看用户**
```
用户: "查看这个小红书博主的信息"
系统: 匹配 xiaohongshu_user 脚本并执行
```

**示例 3: 浏览推荐**
```
用户: "看看小红书首页有什么"
系统: 匹配 xiaohongshu_feed 脚本并执行
```

### 关键词触发

以下关键词可以触发小红书搜索脚本：
- 小红书
- xiaohongshu
- 小红书搜索
- 搜索小红书
- xhs
- 红书
- 搜索
- 查找
- 检索
- 小红书内容
- 小红书笔记
- 红书搜索

## 工作流程

```
用户输入
  ↓
关键词匹配 (ScriptMatcher)
  ↓
参数提取 (LLM)
  ↓
脚本执行 (ScriptExecutor)
  ↓
OpenCLI CLI
  ↓
Browser Bridge 扩展
  ↓
Chrome 浏览器
  ↓
小红书网站
  ↓
返回 JSON 结果
```

## 返回数据格式

### 成功响应
```json
{
  "success": true,
  "keyword": "美食",
  "count": 10,
  "data": [
    {
      "id": "note_id",
      "title": "标题",
      "description": "描述",
      "author": {
        "id": "user_id",
        "nickname": "昵称"
      },
      "stats": {
        "likes": 1000,
        "comments": 50
      }
    }
  ],
  "timestamp": "2024-03-25T10:00:00.000Z"
}
```

### 错误响应

**OpenCLI 未安装**:
```json
{
  "error": "OpenCLI 未安装",
  "message": "请先安装 OpenCLI: npm install -g @jackwener/opencli",
  "installed": false
}
```

**扩展未连接**:
```json
{
  "error": "Browser Bridge 扩展未连接",
  "message": "请确保：1) Chrome 正在运行，2) 已安装 OpenCLI 扩展，3) 已登录小红书",
  "troubleshooting": "运行 \"opencli doctor\" 诊断问题"
}
```

## 测试

### 方法 1: 通过 Nexora UI

1. 启动 Nexora: `npm run dev`
2. 在聊天界面输入: "搜索小红书上的美食"
3. 系统会自动匹配并执行脚本

### 方法 2: 使用 test_script 工具

在 Nexora 中对 ScriptWriter Agent 说：
```
测试 research/xiaohongshu_search 脚本，参数：{"keyword": "美食", "limit": 5}
```

### 方法 3: 直接测试脚本

```bash
cd agents/research/scripts
node -e "require('./xiaohongshu_search.js')({ keyword: '测试', limit: 3 }).then(r => console.log(JSON.stringify(r, null, 2)))"
```

## 故障排查

### 问题 1: opencli 命令未找到

```bash
which opencli
# 如果没有输出
npm install -g @jackwener/opencli
```

### 问题 2: 扩展未连接

```bash
opencli doctor
# 查看诊断信息
```

检查项：
- ✅ Chrome 是否正在运行
- ✅ 扩展是否已安装并启用
- ✅ daemon 是否已启动

### 问题 3: 返回空数据或登录错误

- 在 Chrome 中打开 xiaohongshu.com
- 确认已登录账号
- 尝试手动访问确认网站可用

### 问题 4: 超时错误

- 检查网络连接
- 检查是否有代理影响
- 可以增加脚本中的 timeout 参数

### 问题 5: JSON 解析失败

这通常意味着：
- OpenCLI 返回了错误消息而非 JSON
- 浏览器扩展未正确连接
- 网站结构变化导致 OpenCLI 适配器失效

运行 `opencli doctor` 诊断，或直接运行 `opencli xiaohongshu search "测试"` 查看原始输出。

## 扩展功能

OpenCLI 支持更多小红书命令，可以参考创建更多脚本：

- `notifications` - 获取通知
- `download` - 下载笔记媒体文件
- `publish` - 发布笔记
- `creator-notes` - 创作者笔记列表
- `creator-note-detail` - 笔记详情
- `creator-stats` - 创作者统计

创建新脚本步骤：
1. 复制现有脚本作为模板
2. 修改 frontmatter (name, display_name, keywords, parameters)
3. 修改命令调用逻辑
4. 添加丰富的关键词
5. 测试验证

## 安全注意事项

1. **账号安全**: OpenCLI 复用 Chrome 登录态，不存储任何凭证
2. **请求频率**: 避免过于频繁的请求，可能触发限流
3. **数据隐私**: 搜索内容会发送到小红书服务器
4. **扩展权限**: Browser Bridge 扩展需要访问浏览器标签页的权限

## 相关资源

- [OpenCLI GitHub](https://github.com/jackwener/opencli)
- [OpenCLI 中文文档](https://github.com/jackwener/opencli/blob/main/README.zh-CN.md)
- [Nexora 脚本系统文档](../../agents/script_writer/scripts/README.md)

## 下一步

1. 启动 Nexora 测试脚本加载
2. 安装 OpenCLI 和扩展
3. 尝试用自然语言触发搜索
4. 根据需要添加更多小红书功能脚本

## 维护

- 定期更新 OpenCLI: `npm update -g @jackwener/opencli`
- 检查扩展更新: 访问 GitHub Releases
- 关注小红书 API 变化: OpenCLI 可能需要更新适配器
