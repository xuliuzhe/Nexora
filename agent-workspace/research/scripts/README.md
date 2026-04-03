# 小红书 OpenCLI 脚本集合

本目录包含使用 OpenCLI 访问小红书的脚本集合，供 Research Agent 使用。

## 前置要求

### 1. 安装 OpenCLI

```bash
npm install -g @jackwener/opencli
```

### 2. 安装 Browser Bridge 扩展

1. 到 [OpenCLI Releases](https://github.com/jackwener/opencli/releases) 下载最新的 `opencli-extension.zip`
2. 解压后打开 Chrome 的 `chrome://extensions`
3. 启用右上角的 **开发者模式**
4. 点击 **加载已解压的扩展程序**，选择解压后的文件夹

### 3. 登录小红书

在 Chrome 中打开 [xiaohongshu.com](https://xiaohongshu.com) 并登录你的账号。

### 4. 验证安装

```bash
opencli doctor                    # 检查扩展和 daemon 连接状态
opencli list | grep xiaohongshu   # 查看小红书可用命令
```

## 脚本列表

### 1. xiaohongshu_search.js - 小红书搜索

搜索小红书内容。

**参数**:
- `keyword` (必填): 搜索关键词
- `limit` (可选): 结果数量，默认 10
- `type` (可选): 搜索类型（note/user/topic），默认 note

**触发关键词**:
- 小红书搜索
- 搜索小红书
- 在小红书上搜索
- 小红书查找
- 红书搜索

**示例用法**:
```javascript
const search = require('./xiaohongshu_search.js')
const result = await search({ keyword: '美食', limit: 20 })
```

**用户自然语言**:
- "搜索小红书上关于美食的笔记"
- "在小红书找一下旅游攻略"
- "帮我看看小红书上有没有关于护肤的内容"

### 2. xiaohongshu_user.js - 用户信息

获取小红书用户的详细信息。

**参数**:
- `userId` (必填): 用户ID或主页链接

**触发关键词**:
- 小红书用户
- 查看用户
- 用户信息
- 博主信息

**示例用法**:
```javascript
const user = require('./xiaohongshu_user.js')
const result = await user({ userId: '5f1234567890' })
```

**用户自然语言**:
- "查看这个小红书用户的信息"
- "这个小红书博主的详情"

### 3. xiaohongshu_feed.js - 信息流

获取小红书个人信息流（推荐内容）。

**参数**:
- `limit` (可选): 结果数量，默认 20

**触发关键词**:
- 小红书首页
- 小红书推荐
- 浏览小红书
- 小红书动态

**示例用法**:
```javascript
const feed = require('./xiaohongshu_feed.js')
const result = await feed({ limit: 30 })
```

**用户自然语言**:
- "看看小红书首页有什么"
- "浏览一下小红书推荐的内容"

## 工作原理

### 1. Agent 匹配
当用户说 "搜索小红书上的美食"：
1. ScriptMatcher 通过关键词匹配到 `xiaohongshu_search` 脚本
2. LLM 从任务描述中提取参数：`{ keyword: "美食" }`
3. ScriptExecutor 执行脚本
4. 返回格式化的 JSON 结果

### 2. 浏览器交互
OpenCLI 通过 Browser Bridge 扩展与 Chrome 通信：
```
Agent Task → Script → OpenCLI CLI → Browser Bridge → Chrome → 小红书网站
                                                              ↓
Agent Result ← JSON ← OpenCLI CLI ← Browser Bridge ← Response
```

## 返回数据格式

### 搜索结果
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

## 错误处理

### OpenCLI 未安装
```json
{
  "error": "OpenCLI 未安装",
  "message": "请先安装 OpenCLI: npm install -g @jackwener/opencli",
  "installed": false
}
```

### 扩展未连接
```json
{
  "error": "Browser Bridge 扩展未连接",
  "message": "请确保：1) Chrome 正在运行，2) 已安装 OpenCLI 扩展，3) 已登录小红书",
  "troubleshooting": "运行 \"opencli doctor\" 诊断问题"
}
```

### 未登录
```json
{
  "error": "未登录小红书",
  "message": "请在 Chrome 中打开 xiaohongshu.com 并登录"
}
```

## 测试脚本

可以直接测试脚本是否工作：

```bash
# 测试搜索
node -e "require('./xiaohongshu_search.js')({ keyword: '测试', limit: 5 }).then(console.log)"

# 测试信息流
node -e "require('./xiaohongshu_feed.js')({ limit: 10 }).then(console.log)"
```

或者在 Nexora 中使用 test_script 工具：

```
使用 test_script 测试 research/xiaohongshu_search，参数：{"keyword": "美食", "limit": 5}
```

## 故障排查

### 1. 命令未找到

```bash
which opencli
# 如果没有输出，说明 OpenCLI 未安装或未在 PATH 中
npm install -g @jackwener/opencli
```

### 2. 扩展未连接

```bash
opencli doctor
# 查看诊断信息，确保 Chrome 和扩展都正常
```

### 3. 返回空数据

- 检查是否已在 Chrome 中登录小红书
- 尝试在 Chrome 中手动访问小红书，确认可以正常访问
- 查看 Chrome 扩展是否已启用

### 4. 超时错误

- 网络可能较慢，可以增加 timeout 参数
- 检查代理设置是否影响 Chrome 访问

## 扩展更多功能

OpenCLI 支持更多小红书命令，你可以参考创建更多脚本：

- `notifications` - 获取通知
- `download` - 下载笔记中的媒体文件
- `publish` - 发布笔记
- `creator-notes` - 获取创作者笔记列表
- `creator-stats` - 获取创作者统计数据

创建新脚本的步骤：
1. 查看 OpenCLI 命令：`opencli xiaohongshu --help`
2. 参考现有脚本模板
3. 设计丰富的关键词以便匹配
4. 测试并验证

## 相关资源

- [OpenCLI GitHub](https://github.com/jackwener/opencli)
- [OpenCLI 中文文档](https://github.com/jackwener/opencli/blob/main/README.zh-CN.md)
- [小红书开放平台](https://open.xiaohongshu.com/)
