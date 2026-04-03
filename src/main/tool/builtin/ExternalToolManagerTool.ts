/**
 * ExternalToolManagerTool - 外部 CLI 工具管理器
 *
 * 用于检查、显示和管理外部 CLI 工具（如 OpenCLI）的安装状态
 */

import { exec } from 'child_process'
import { promisify } from 'util'
import type { ToolExecutor, ToolContext, ToolResult } from '../types'
import type { ToolDefinition } from '../../llm/types'
import { createChildLogger } from '../../logger'

const execAsync = promisify(exec)
const log = createChildLogger('external-tool-manager')

export interface ExternalToolManagerParams {
  action: 'list' | 'check' | 'info'
  toolName?: string  // 用于 check 和 info 操作
}

interface ExternalTool {
  name: string
  displayName: string
  command: string  // 检查命令
  versionCommand?: string  // 获取版本的命令
  description: string
  installCommand: string
  docsUrl?: string
  requiredFor?: string[]  // 哪些脚本依赖它
}

// 已知的外部工具配置
const KNOWN_TOOLS: ExternalTool[] = [
  {
    name: 'opencli',
    displayName: 'OpenCLI',
    command: 'opencli',
    versionCommand: 'opencli --version',
    description: '将任何网站、Electron 应用或本地 CLI 转换为命令行工具',
    installCommand: 'npm install -g @jackwener/opencli',
    docsUrl: 'https://github.com/jackwener/opencli',
    requiredFor: ['xiaohongshu_search', 'xiaohongshu_user', 'xiaohongshu_feed']
  },
  {
    name: 'yt-dlp',
    displayName: 'yt-dlp',
    command: 'yt-dlp',
    versionCommand: 'yt-dlp --version',
    description: '视频下载工具，支持 YouTube、B站等多个平台',
    installCommand: 'pip install yt-dlp',
    docsUrl: 'https://github.com/yt-dlp/yt-dlp'
  },
  {
    name: 'ffmpeg',
    displayName: 'FFmpeg',
    command: 'ffmpeg',
    versionCommand: 'ffmpeg -version',
    description: '音视频处理工具',
    installCommand: 'brew install ffmpeg  # macOS\napt install ffmpeg  # Ubuntu',
    docsUrl: 'https://ffmpeg.org/'
  },
  {
    name: 'gh',
    displayName: 'GitHub CLI',
    command: 'gh',
    versionCommand: 'gh --version',
    description: 'GitHub 官方命令行工具',
    installCommand: 'brew install gh  # macOS\napt install gh  # Ubuntu',
    docsUrl: 'https://cli.github.com/'
  }
]

export class ExternalToolManagerTool implements ToolExecutor {
  readonly definition: ToolDefinition = {
    type: 'function',
    function: {
      name: 'external_tool_manager',
      description: '管理外部 CLI 工具。可以列出所有已知工具、检查安装状态、获取工具信息。用于了解脚本依赖的外部工具。',
      parameters: {
        type: 'object',
        properties: {
          action: {
            type: 'string',
            enum: ['list', 'check', 'info'],
            description: '操作类型：list=列出所有工具，check=检查工具是否安装，info=获取工具详细信息'
          },
          toolName: {
            type: 'string',
            description: '工具名称（用于 check 和 info 操作）'
          }
        },
        required: ['action']
      }
    }
  }

  async execute(args: Record<string, unknown>, context: ToolContext): Promise<ToolResult> {
    try {
      const { action, toolName } = args as ExternalToolManagerParams

      if (action === 'list') {
        return await this.listTools()
      } else if (action === 'check') {
        if (!toolName) {
          return { success: false, output: '缺少参数: toolName' }
        }
        return await this.checkTool(toolName)
      } else if (action === 'info') {
        if (!toolName) {
          return { success: false, output: '缺少参数: toolName' }
        }
        return await this.getToolInfo(toolName)
      }

      return { success: false, output: `未知操作: ${action}` }
    } catch (err: any) {
      log.error({ err }, 'External tool manager failed')
      return { success: false, output: `工具管理失败: ${err.message}` }
    }
  }

  /**
   * 列出所有已知工具及其安装状态
   */
  private async listTools(): Promise<ToolResult> {
    const results: string[] = []
    results.push('## 外部 CLI 工具列表\n')

    for (const tool of KNOWN_TOOLS) {
      const installed = await this.isToolInstalled(tool.command)
      const status = installed ? '✅ 已安装' : '❌ 未安装'

      let version = ''
      if (installed && tool.versionCommand) {
        try {
          const { stdout } = await execAsync(tool.versionCommand)
          version = ` (${stdout.trim().split('\n')[0]})`
        } catch {
          // 忽略版本获取失败
        }
      }

      results.push(`### ${tool.displayName} ${status}${version}`)
      results.push(`- **名称**: ${tool.name}`)
      results.push(`- **描述**: ${tool.description}`)

      if (tool.requiredFor && tool.requiredFor.length > 0) {
        results.push(`- **依赖脚本**: ${tool.requiredFor.join(', ')}`)
      }

      if (!installed) {
        results.push(`- **安装命令**: \`${tool.installCommand}\``)
      }

      if (tool.docsUrl) {
        results.push(`- **文档**: ${tool.docsUrl}`)
      }

      results.push('')
    }

    log.info('Listed external tools')

    return {
      success: true,
      output: results.join('\n')
    }
  }

  /**
   * 检查特定工具是否已安装
   */
  private async checkTool(toolName: string): Promise<ToolResult> {
    const tool = KNOWN_TOOLS.find(t => t.name === toolName)

    if (!tool) {
      return {
        success: false,
        output: `未知工具: ${toolName}\n\n可用工具: ${KNOWN_TOOLS.map(t => t.name).join(', ')}`
      }
    }

    const installed = await this.isToolInstalled(tool.command)

    let version = 'unknown'
    if (installed && tool.versionCommand) {
      try {
        const { stdout } = await execAsync(tool.versionCommand)
        version = stdout.trim().split('\n')[0]
      } catch {
        // 忽略
      }
    }

    const result: string[] = []
    result.push(`## ${tool.displayName}`)
    result.push(``)
    result.push(`**状态**: ${installed ? '✅ 已安装' : '❌ 未安装'}`)

    if (installed) {
      result.push(`**版本**: ${version}`)
      result.push(`**命令**: ${tool.command}`)
    } else {
      result.push(``)
      result.push(`### 安装方法`)
      result.push(`\`\`\`bash`)
      result.push(tool.installCommand)
      result.push(`\`\`\``)
    }

    if (tool.requiredFor && tool.requiredFor.length > 0) {
      result.push(``)
      result.push(`**依赖此工具的脚本**: ${tool.requiredFor.join(', ')}`)
    }

    log.info({ toolName, installed, version }, 'Checked external tool')

    return {
      success: true,
      output: result.join('\n')
    }
  }

  /**
   * 获取工具详细信息
   */
  private async getToolInfo(toolName: string): Promise<ToolResult> {
    const tool = KNOWN_TOOLS.find(t => t.name === toolName)

    if (!tool) {
      return {
        success: false,
        output: `未知工具: ${toolName}`
      }
    }

    const installed = await this.isToolInstalled(tool.command)

    const result: string[] = []
    result.push(`## ${tool.displayName}`)
    result.push(``)
    result.push(`**描述**: ${tool.description}`)
    result.push(`**状态**: ${installed ? '✅ 已安装' : '❌ 未安装'}`)
    result.push(`**命令**: ${tool.command}`)
    result.push(``)
    result.push(`### 安装`)
    result.push(`\`\`\`bash`)
    result.push(tool.installCommand)
    result.push(`\`\`\``)

    if (tool.docsUrl) {
      result.push(``)
      result.push(`### 文档`)
      result.push(tool.docsUrl)
    }

    if (tool.requiredFor && tool.requiredFor.length > 0) {
      result.push(``)
      result.push(`### 依赖此工具的脚本`)
      result.push(tool.requiredFor.map(s => `- ${s}`).join('\n'))
    }

    // 如果是 OpenCLI，显示额外信息
    if (toolName === 'opencli' && installed) {
      result.push(``)
      result.push(`### OpenCLI 配置`)
      result.push(``)
      result.push(`1. **安装 Browser Bridge 扩展**`)
      result.push(`   - 下载: https://github.com/jackwener/opencli/releases`)
      result.push(`   - 解压后在 Chrome 中加载（chrome://extensions）`)
      result.push(``)
      result.push(`2. **登录目标网站**`)
      result.push(`   - 在 Chrome 中打开并登录（如 xiaohongshu.com）`)
      result.push(``)
      result.push(`3. **验证连接**`)
      result.push(`   \`\`\`bash`)
      result.push(`   opencli doctor`)
      result.push(`   \`\`\``)
    }

    return {
      success: true,
      output: result.join('\n')
    }
  }

  /**
   * 检查命令是否存在
   */
  private async isToolInstalled(command: string): Promise<boolean> {
    try {
      await execAsync(`which ${command}`)
      return true
    } catch {
      return false
    }
  }
}
