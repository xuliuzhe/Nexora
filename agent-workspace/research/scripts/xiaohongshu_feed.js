/*
---
name: xiaohongshu_feed
display_name: 小红书信息流
description: 使用 OpenCLI 获取小红书的个人信息流（推荐内容）。需要先在 Chrome 中登录小红书。
keywords:
  - 小红书
  - xiaohongshu
  - 信息流
  - feed
  - 推荐
  - 首页
  - 动态
  - 小红书首页
  - 推荐内容
  - 浏览小红书
parameters:
  - name: limit
    type: number
    description: 返回结果数量限制，默认 20
    required: false
output_type: json
timeout: 60000
enabled: true
---
*/

const { exec } = require('child_process')
const { promisify } = require('util')
const execAsync = promisify(exec)

/**
 * 小红书信息流
 * @param {Object} params - 查询参数
 * @param {number} [params.limit=20] - 结果数量限制
 * @returns {Promise<Object>} 信息流内容
 */
async function xiaohongshuFeed(params) {
  const limit = params.limit || 20

  // 检查 opencli 是否安装
  try {
    await execAsync('which opencli')
  } catch {
    return {
      error: 'OpenCLI 未安装',
      message: '请先安装 OpenCLI: npm install -g @jackwener/opencli',
      installed: false
    }
  }

  // 构建命令
  const command = `opencli xiaohongshu feed --limit ${limit} --format json`

  try {
    const { stdout, stderr } = await execAsync(command, {
      timeout: 60000,
      maxBuffer: 20 * 1024 * 1024
    })

    if (stderr && stderr.trim()) {
      console.error('OpenCLI 警告:', stderr)
    }

    try {
      const result = JSON.parse(stdout)
      return {
        success: true,
        count: result.length || 0,
        data: result,
        message: `成功获取 ${result.length || 0} 条推荐内容`,
        timestamp: new Date().toISOString()
      }
    } catch (parseErr) {
      return {
        error: 'JSON 解析失败',
        rawOutput: stdout
      }
    }
  } catch (error) {
    if (error.killed) {
      throw new Error('获取信息流超时（超过 60 秒）')
    }
    throw new Error(`获取信息流失败: ${error.message}`)
  }
}

module.exports = xiaohongshuFeed
