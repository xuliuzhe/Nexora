/**
 * WriteScriptTool - 写入脚本文件到 Agent 的 scripts/ 目录
 */

import fs from 'fs'
import path from 'path'
import type { ToolExecutor, ToolContext, ToolResult } from '../types'
import type { ToolDefinition } from '../../llm/types'
import { createChildLogger } from '../../logger'

const log = createChildLogger('write-script-tool')

export interface WriteScriptParams {
  agentName: string
  scriptName: string
  scriptType: 'javascript' | 'shell' | 'python'
  metadata: {
    display_name: string
    description: string
    keywords: string[]
    parameters?: Array<{
      name: string
      type: string
      description: string
      required: boolean
    }>
    output_type?: string
    enabled?: boolean
  }
  code: string
}

export class WriteScriptTool implements ToolExecutor {
  readonly definition: ToolDefinition = {
    type: 'function',
    function: {
      name: 'write_script',
      description: '将脚本写入到指定 Agent 的 scripts 目录。用于创建新脚本或更新现有脚本。',
      parameters: {
        type: 'object',
        properties: {
          agentName: { type: 'string', description: 'Agent 名称' },
          scriptName: { type: 'string', description: '脚本名称（不含扩展名）' },
          scriptType: { type: 'string', enum: ['javascript', 'shell', 'python'], description: '脚本类型' },
          metadata: {
            type: 'object',
            description: '脚本元数据',
            properties: {
              display_name: { type: 'string' },
              description: { type: 'string' },
              keywords: { type: 'array', items: { type: 'string' } },
              parameters: { type: 'array' },
              output_type: { type: 'string' },
              enabled: { type: 'boolean' }
            },
            required: ['display_name', 'description', 'keywords']
          },
          code: { type: 'string', description: '脚本代码' }
        },
        required: ['agentName', 'scriptName', 'scriptType', 'metadata', 'code']
      }
    }
  }

  private agentsRootPath: string

  constructor(agentsRootPath: string) {
    this.agentsRootPath = agentsRootPath
  }

  async execute(args: Record<string, unknown>, context: ToolContext): Promise<ToolResult> {
    try {
      const { agentName, scriptName, scriptType, metadata, code } = args as any as WriteScriptParams

      // 验证参数
      if (!agentName || !scriptName || !scriptType || !metadata || !code) {
        return {
          success: false,
          output: '缺少必需参数：agentName, scriptName, scriptType, metadata, code'
        }
      }

      // 查找 Agent 目录
      const agentDir = this.findAgentDirectory(this.agentsRootPath, agentName)
      if (!agentDir) {
        return {
          success: false,
          output: `未找到 Agent: ${agentName}`
        }
      }

      // 确保 scripts 目录存在
      const scriptsDir = path.join(agentDir, 'scripts')
      if (!fs.existsSync(scriptsDir)) {
        fs.mkdirSync(scriptsDir, { recursive: true })
      }

      // 根据类型生成文件扩展名
      const ext = this.getFileExtension(scriptType)
      const fileName = `${scriptName}${ext}`
      const filePath = path.join(scriptsDir, fileName)

      // 生成完整的脚本内容
      const fullContent = this.generateScriptContent(scriptType, metadata, code, scriptName)

      // 写入文件
      fs.writeFileSync(filePath, fullContent, 'utf-8')

      log.info({ agentName, scriptName, filePath }, 'Script written successfully')

      return {
        success: true,
        output: `脚本已成功写入: ${filePath}\n\n请重启应用以加载新脚本。`
      }
    } catch (err: any) {
      log.error({ err }, 'Failed to write script')
      return {
        success: false,
        output: `写入脚本失败: ${err.message}`
      }
    }
  }

  /**
   * 递归查找 Agent 目录
   */
  private findAgentDirectory(rootPath: string, targetAgentName: string): string | null {
    if (!fs.existsSync(rootPath)) {
      return null
    }

    const entries = fs.readdirSync(rootPath, { withFileTypes: true })

    // 检查是否是目标 Agent 目录
    const hasProfile = entries.some(e => e.isFile() && e.name === 'profile.md')
    if (hasProfile && path.basename(rootPath) === targetAgentName) {
      return rootPath
    }

    // 递归查找子目录
    for (const entry of entries) {
      if (entry.isDirectory()) {
        const subPath = path.join(rootPath, entry.name)
        const found = this.findAgentDirectory(subPath, targetAgentName)
        if (found) return found
      }
    }

    return null
  }

  /**
   * 获取文件扩展名
   */
  private getFileExtension(scriptType: string): string {
    switch (scriptType) {
      case 'javascript': return '.js'
      case 'shell': return '.sh'
      case 'python': return '.py'
      default: return '.txt'
    }
  }

  /**
   * 生成完整的脚本内容（包含 frontmatter）
   */
  private generateScriptContent(
    scriptType: string,
    metadata: WriteScriptParams['metadata'],
    code: string,
    scriptName: string
  ): string {
    const yamlLines: string[] = []
    yamlLines.push(`name: ${scriptName}`)
    yamlLines.push(`display_name: ${metadata.display_name}`)
    yamlLines.push(`description: ${metadata.description}`)

    if (metadata.keywords && metadata.keywords.length > 0) {
      yamlLines.push('keywords:')
      metadata.keywords.forEach(kw => yamlLines.push(`  - ${kw}`))
    }

    if (metadata.parameters && metadata.parameters.length > 0) {
      yamlLines.push('parameters:')
      metadata.parameters.forEach(p => {
        yamlLines.push(`  - name: ${p.name}`)
        yamlLines.push(`    type: ${p.type}`)
        yamlLines.push(`    description: ${p.description}`)
        yamlLines.push(`    required: ${p.required}`)
      })
    }

    if (metadata.output_type) {
      yamlLines.push(`output_type: ${metadata.output_type}`)
    }

    yamlLines.push(`enabled: ${metadata.enabled !== false}`)

    const yaml = yamlLines.join('\n')

    if (scriptType === 'javascript') {
      return `/*
---
${yaml}
---
*/

${code}
`
    } else if (scriptType === 'shell') {
      const yamlCommented = yaml.split('\n').map(line => `# ${line}`).join('\n')
      return `#!/bin/bash
# ---
${yamlCommented}
# ---

${code}
`
    } else if (scriptType === 'python') {
      return `"""
---
${yaml}
---
"""

${code}
`
    }

    return code
  }
}
