/*
---
name: xiaohongshu_user
display_name: 小红书用户信息
description: 使用 OpenCLI 获取小红书用户的详细信息和笔记列表。需要先在 Chrome 中登录小红书。
keywords:
  - 小红书
  - xiaohongshu
  - 用户
  - user
  - 博主
  - 作者
  - 小红书用户
  - 用户信息
  - 查看用户
  - 用户详情
parameters:
  - name: userId
    type: string
    description: 小红书用户ID或用户主页链接
    required: true
output_type: json
timeout: 60000
enabled: true
---
*/

const { exec } = require('child_process')
const { promisify } = require('util')
const execAsync = promisify(exec)

/**
 * 小红书用户信息查询
 * @param {Object} params - 查询参数
 * @param {string} params.userId - 用户ID或主页链接
 * @returns {Promise<Object>} 用户信息
 */
async function xiaohongshuUser(params) {
  if (!params.userId) {
    throw new Error('缺少必需参数: userId')
  }

  const userId = params.userId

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
  const command = `opencli xiaohongshu user "${userId}" --format json`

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
        data: result,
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
      throw new Error('查询超时（超过 60 秒）')
    }
    throw new Error(`查询用户信息失败: ${error.message}`)
  }
}

module.exports = xiaohongshuUser
