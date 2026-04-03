/*
---
name: opencli_query_js
display_name: OpenCLI 查询 (JavaScript版)
description: 使用 OpenCLI 工具查询数据的 JavaScript 实现。展示如何用 JS 封装外部 CLI 工具。
keywords:
  - opencli
  - OpenCLI
  - 查询
  - query
  - 获取
  - get
  - javascript
  - js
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
*/

const { exec } = require('child_process')
const { promisify } = require('util')
const execAsync = promisify(exec)

/**
 * OpenCLI 查询函数
 * @param {Object} params - 查询参数
 * @param {string} params.query - 查询关键词
 * @param {string} [params.format='json'] - 输出格式
 * @param {number} [params.limit] - 结果数量限制
 * @returns {Promise<Object>} 查询结果
 */
async function opencliQuery(params) {
  // 参数验证
  if (!params.query) {
    throw new Error('缺少必需参数: query')
  }

  const query = params.query
  const format = params.format || 'json'
  const limit = params.limit || 10

  // 构建命令
  let command = `opencli query "${query}" --format "${format}"`
  if (limit) {
    command += ` --limit ${limit}`
  }

  try {
    // 先检查 opencli 是否安装
    try {
      await execAsync('which opencli')
    } catch {
      return {
        error: 'opencli 未安装',
        message: '请先安装 opencli 工具: npm install -g opencli',
        installed: false
      }
    }

    // 执行命令
    const { stdout, stderr } = await execAsync(command, {
      timeout: 30000,
      maxBuffer: 10 * 1024 * 1024 // 10MB
    })

    // 处理警告信息
    if (stderr) {
      console.error('OpenCLI 警告:', stderr)
    }

    // 解析输出
    if (format === 'json') {
      try {
        return JSON.parse(stdout)
      } catch (parseErr) {
        return {
          error: 'JSON 解析失败',
          rawOutput: stdout
        }
      }
    } else {
      return {
        success: true,
        data: stdout,
        format: 'text'
      }
    }
  } catch (error) {
    // 错误处理
    if (error.killed) {
      throw new Error(`命令执行超时（超过 30 秒）`)
    }
    throw new Error(`OpenCLI 执行失败: ${error.message}`)
  }
}

module.exports = opencliQuery
