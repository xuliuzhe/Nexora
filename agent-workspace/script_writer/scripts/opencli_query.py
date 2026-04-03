"""
---
name: opencli_query_py
display_name: OpenCLI 查询 (Python版)
description: 使用 OpenCLI 工具查询数据的 Python 实现。展示如何用 Python 封装外部 CLI 工具。
keywords:
  - opencli
  - OpenCLI
  - 查询
  - query
  - 获取
  - get
  - python
  - py
  - opencli查询
  - 用opencli获取数据
parameters:
  - name: query
    type: string
    description: 查询关键词或条件
    required: true
  - name: format
    type: string
    description: 输出格式（json/text），默认 json
    required: false
  - name: limit
    type: number
    description: 返回结果数量限制
    required: false
output_type: json
timeout: 30000
enabled: true
---
"""

import subprocess
import json
import sys
import shutil

def opencli_query(params):
    """
    OpenCLI 查询函数

    Args:
        params (dict): 查询参数
            - query (str): 查询关键词（必填）
            - format (str): 输出格式，默认 'json'
            - limit (int): 结果数量限制，默认 10

    Returns:
        dict: 查询结果
    """
    # 参数验证
    if 'query' not in params:
        raise ValueError('缺少必需参数: query')

    query = params['query']
    output_format = params.get('format', 'json')
    limit = params.get('limit', 10)

    # 检查 opencli 是否安装
    if not shutil.which('opencli'):
        return {
            'error': 'opencli 未安装',
            'message': '请先安装 opencli 工具: pip install opencli',
            'installed': False
        }

    # 构建命令
    cmd = ['opencli', 'query', query, '--format', output_format]
    if limit:
        cmd.extend(['--limit', str(limit)])

    try:
        # 执行命令
        result = subprocess.run(
            cmd,
            capture_output=True,
            text=True,
            timeout=30,
            check=True
        )

        # 处理警告
        if result.stderr:
            print(f'OpenCLI 警告: {result.stderr}', file=sys.stderr)

        # 解析输出
        if output_format == 'json':
            try:
                return json.loads(result.stdout)
            except json.JSONDecodeError:
                return {
                    'error': 'JSON 解析失败',
                    'rawOutput': result.stdout
                }
        else:
            return {
                'success': True,
                'data': result.stdout,
                'format': 'text'
            }

    except subprocess.TimeoutExpired:
        raise Exception('命令执行超时（超过 30 秒）')
    except subprocess.CalledProcessError as e:
        raise Exception(f'OpenCLI 执行失败: {e.stderr}')
    except Exception as e:
        raise Exception(f'执行异常: {str(e)}')

if __name__ == '__main__':
    # 命令行参数解析
    if len(sys.argv) < 3:
        print(json.dumps({'error': '参数不足，需要: --query <value>'}))
        sys.exit(1)

    # 解析参数
    params = {}
    i = 1
    while i < len(sys.argv):
        if sys.argv[i] == '--query':
            params['query'] = sys.argv[i + 1]
            i += 2
        elif sys.argv[i] == '--format':
            params['format'] = sys.argv[i + 1]
            i += 2
        elif sys.argv[i] == '--limit':
            params['limit'] = int(sys.argv[i + 1])
            i += 2
        else:
            i += 1

    # 执行查询
    try:
        result = opencli_query(params)
        print(json.dumps(result, ensure_ascii=False, indent=2))
    except Exception as e:
        print(json.dumps({'error': str(e)}), file=sys.stderr)
        sys.exit(1)
