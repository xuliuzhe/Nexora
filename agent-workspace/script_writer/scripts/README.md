# OpenCLI 脚本示例

本目录包含三个示例脚本，展示如何将外部 CLI 工具（OpenCLI）封装成 Agent 可调用的脚本。

## 脚本列表

### 1. opencli_query.sh (Shell 版本)
- **适用场景**: 简单的命令行调用，快速封装
- **优点**: 启动快，依赖少，适合简单场景
- **位置**: `scripts/opencli_query.sh`

### 2. opencli_query.js (JavaScript 版本)
- **适用场景**: 需要 JSON 处理、异步操作
- **优点**: 错误处理完善，支持复杂数据转换
- **位置**: `scripts/opencli_query.js`

### 3. opencli_query.py (Python 版本)
- **适用场景**: 数据分析、科学计算
- **优点**: 生态丰富，适合数据处理
- **位置**: `scripts/opencli_query.py`

## 脚本特点

所有三个脚本都实现了相同的功能，但使用不同的语言：

### 参数
- `query` (必填): 查询关键词或条件
- `format` (可选): 输出格式（json/text），默认 json
- `limit` (可选): 返回结果数量限制

### 关键词
为了让脚本容易被匹配，设置了丰富的关键词：
- 工具名称: opencli, OpenCLI
- 动作: 查询, query, 获取, get, 检索, search
- 组合: "opencli查询", "用opencli获取"

### 安全性
- ✅ 参数验证
- ✅ 工具存在性检查
- ✅ 超时控制（30秒）
- ✅ 错误处理和友好的错误信息
- ✅ 参数化调用（防止注入）

## 使用方法

### 通过 Agent 系统调用
当用户说："用 OpenCLI 查询用户数据"，系统会：
1. 通过关键词匹配到这些脚本
2. 使用 LLM 提取参数：`{ "query": "用户数据" }`
3. 执行脚本并返回结果

### 直接测试

**Shell 版本**:
```bash
./opencli_query.sh --query "test" --format json
```

**JavaScript 版本**:
```bash
node opencli_query.js
# 或通过 require 调用：
# const opencliQuery = require('./opencli_query.js')
# opencliQuery({ query: 'test', format: 'json' })
```

**Python 版本**:
```bash
python3 opencli_query.py --query "test" --format json
```

## Frontmatter 格式

所有脚本都使用 YAML frontmatter 来定义元数据：

**Shell (注释形式)**:
```bash
#!/bin/bash
# ---
# name: script_name
# display_name: 脚本显示名称
# keywords:
#   - keyword1
#   - keyword2
# parameters:
#   - name: param1
#     type: string
#     required: true
# ---
```

**JavaScript (注释块)**:
```javascript
/*
---
name: script_name
display_name: 脚本显示名称
keywords:
  - keyword1
---
*/
```

**Python (文档字符串)**:
```python
"""
---
name: script_name
display_name: 脚本显示名称
keywords:
  - keyword1
---
"""
```

## 封装新工具的步骤

1. **了解工具**: 研究 CLI 工具的命令、参数和输出格式
2. **选择语言**: 根据场景选择 Shell/JavaScript/Python
3. **编写脚本**: 参考本目录的示例模板
4. **设置关键词**: 5-8个关键词，覆盖各种表达方式
5. **参数定义**: 明确每个参数的类型、描述、是否必填
6. **错误处理**: 参数验证、工具检查、超时控制
7. **测试验证**: 使用 test_script 工具测试

## 注意事项

⚠️ **这是示例脚本**: OpenCLI 可能不是真实存在的工具，这些脚本仅用于演示如何封装 CLI 工具。

✅ **实际使用时**: 请根据你要封装的实际 CLI 工具修改命令、参数和错误处理逻辑。

💡 **最佳实践**:
- 每个功能创建单独的脚本，不要创建大而全的脚本
- 关键词要覆盖用户可能的各种表达方式
- 输出统一使用 JSON 格式，便于解析
- 设置合理的超时时间（通常 30 秒）
- 永远不要直接拼接用户输入到命令中

## 扩展示例

基于这些模板，你可以封装各种 CLI 工具：

- **数据库工具**: `psql`, `mysql`, `mongosh`
- **云服务**: `aws`, `gcloud`, `azure`
- **开发工具**: `git`, `docker`, `kubectl`
- **系统工具**: `ffmpeg`, `imagemagick`, `curl`

每个工具的每个主要功能都应该创建一个独立的脚本。
