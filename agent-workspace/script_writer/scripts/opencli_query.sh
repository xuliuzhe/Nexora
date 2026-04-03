#!/bin/bash
# ---
# name: opencli_query
# display_name: OpenCLI 查询
# description: 使用 OpenCLI 工具查询数据。这是一个示例脚本，展示如何封装外部 CLI 工具。
# keywords:
#   - opencli
#   - OpenCLI
#   - 查询
#   - query
#   - 获取
#   - get
#   - 检索
#   - search
#   - opencli查询
#   - 用opencli获取
# parameters:
#   - name: query
#     type: string
#     description: 查询关键词或条件
#     required: true
#   - name: format
#     type: string
#     description: 输出格式（json/text）
#     required: false
# output_type: json
# timeout: 30000
# enabled: true
# ---

# 参数解析
query=""
format="json"

while [[ $# -gt 0 ]]; do
  case $1 in
    --query)
      query="$2"
      shift 2
      ;;
    --format)
      format="$2"
      shift 2
      ;;
    *)
      shift
      ;;
  esac
done

# 参数验证
if [ -z "$query" ]; then
  echo '{"error": "缺少必需参数: query"}' >&2
  exit 1
fi

# 检查 opencli 是否安装
if ! command -v opencli &> /dev/null; then
  echo '{"error": "opencli 未安装，请先安装 opencli 工具"}' >&2
  exit 1
fi

# 执行 opencli 命令
result=$(opencli query "$query" --format "$format" 2>&1)
exit_code=$?

# 错误处理
if [ $exit_code -ne 0 ]; then
  echo "{\"error\": \"OpenCLI 执行失败\", \"details\": \"$result\"}" >&2
  exit $exit_code
fi

# 返回结果
echo "$result"
