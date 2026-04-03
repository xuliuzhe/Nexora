/*
---
name: xiaohongshu_search
display_name: 小红书搜索
description: 使用 OpenCLI 在小红书上搜索内容。支持搜索笔记、用户、话题等。需要先在 Chrome 中登录小红书，并安装 OpenCLI 扩展。
keywords:
  - 小红书
  - xiaohongshu
  - 小红书搜索
  - 搜索小红书
  - xhs
  - 红书
  - 搜索
  - search
  - 查找
  - 检索
  - 小红书内容
  - 小红书笔记
  - 红书搜索
parameters:
  - name: keyword
    type: string
    description: 搜索关键词
    required: true
  - name: limit
    type: number
    description: 返回结果数量限制，默认 10
    required: false
  - name: type
    type: string
    description: 搜索类型（note/user/topic），默认 note（笔记）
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
 * 小红书搜索函数
 * @param {Object} params - 搜索参数
 * @param {string} params.keyword - 搜索关键词
 * @param {number} [params.limit=10] - 结果数量限制
 * @param {string} [params.type='note'] - 搜索类型
 * @returns {Promise<Object>} 搜索结果
 */
async function xiaohongshuSearch(params) {
  // 参数验证
  if (!params.keyword) {
    throw new Error('缺少必需参数: keyword')
  }

  const keyword = params.keyword
  const limit = params.limit || 10
  const type = params.type || 'note'

  // 检查 opencli 是否安装
  try {
    await execAsync('which opencli')
  } catch {
    return {
      error: 'OpenCLI 未安装',
      message: '请先安装 OpenCLI: npm install -g @jackwener/opencli',
      installGuide: 'https://github.com/jackwener/opencli',
      installed: false
    }
  }

  // 检查 Chrome 扩展是否安装
  console.log('提示: 请确保已在 Chrome 中安装 OpenCLI Browser Bridge 扩展，并已登录小红书')

  // 构建命令
  const command = `opencli xiaohongshu search "${keyword}" --limit ${limit} --format json`

  try {
    // 执行命令
    const { stdout, stderr } = await execAsync(command, {
      timeout: 60000,
      maxBuffer: 20 * 1024 * 1024, // 20MB
      env: { ...process.env }
    })

    // 处理警告信息
    if (stderr && stderr.trim()) {
      console.error('OpenCLI 警告:', stderr)
    }

    // 解析输出
    try {
      const result = JSON.parse(stdout)

      // 格式化结果
      return {
        success: true,
        keyword: keyword,
        type: type,
        count: result.length || 0,
        data: result,
        message: `成功搜索到 ${result.length || 0} 条小红书内容`,
        timestamp: new Date().toISOString()
      }
    } catch (parseErr) {
      return {
        error: 'JSON 解析失败',
        rawOutput: stdout,
        message: '可能是 OpenCLI 返回了非 JSON 格式的数据，或者浏览器扩展未连接'
      }
    }
  } catch (error) {
    // 错误处理
    if (error.killed) {
      throw new Error('搜索超时（超过 60 秒）')
    }

    // 检查是否是扩展未连接的错误
    if (error.stderr && error.stderr.includes('extension')) {
      return {
        error: 'Browser Bridge 扩展未连接',
        message: '请确保：1) Chrome 正在运行，2) 已安装 OpenCLI 扩展，3) 已登录小红书',
        troubleshooting: '运行 "opencli doctor" 诊断问题',
        installed: true
      }
    }

    // 检查是否是未登录的错误
    if (error.stderr && (error.stderr.includes('login') || error.stderr.includes('登录'))) {
      return {
        error: '未登录小红书',
        message: '请在 Chrome 中打开 xiaohongshu.com 并登录',
        installed: true
      }
    }

    throw new Error(`小红书搜索失败: ${error.message}`)
  }
}

module.exports = xiaohongshuSearch
