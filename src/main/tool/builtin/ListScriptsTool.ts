/**
 * ListScriptsTool - 列出指定 Agent 的所有脚本
 */

import type { ToolExecutor, ToolContext, ToolResult } from '../types'
import type { ToolDefinition } from '../../llm/types'
import type { ScriptLoader } from '../../script/ScriptLoader'
import { createChildLogger } from '../../logger'

const log = createChildLogger('list-scripts-tool')

export interface ListScriptsParams {
  agentName?: string  // 可选，不传则列出所有脚本
}

export class ListScriptsTool implements ToolExecutor {
  readonly definition: ToolDefinition = {
    type: 'function',
    function: {
      name: 'list_scripts',
      description: '列出指定 Agent 的所有脚本，或列出系统中所有脚本。',
      parameters: {
        type: 'object',
        properties: {
          agentName: { type: 'string', description: 'Agent 名称（可选，不传则列出所有脚本）' }
        }
      }
    }
  }

  constructor(private scriptLoader: ScriptLoader) {}

  async execute(args: Record<string, unknown>, context: ToolContext): Promise<ToolResult> {
    try {
      const { agentName } = args as ListScriptsParams

      let scripts
      if (agentName) {
        scripts = this.scriptLoader.getScriptsByAgent(agentName)
      } else {
        scripts = this.scriptLoader.getAllScripts()
      }

      if (scripts.length === 0) {
        return {
          success: true,
          output: agentName
            ? `Agent "${agentName}" 没有脚本。`
            : '系统中没有脚本。'
        }
      }

      // 格式化输出
      const lines: string[] = []

      if (agentName) {
        lines.push(`## Agent "${agentName}" 的脚本\n`)
      } else {
        lines.push('## 系统中所有脚本\n')
      }

      // 按 Agent 分组
      const scriptsByAgent = new Map<string, typeof scripts>()
      for (const script of scripts) {
        if (!scriptsByAgent.has(script.agentName)) {
          scriptsByAgent.set(script.agentName, [])
        }
        scriptsByAgent.get(script.agentName)!.push(script)
      }

      for (const [agent, agentScripts] of scriptsByAgent.entries()) {
        if (!agentName) {
          lines.push(`\n### ${agent}`)
        }

        for (const script of agentScripts) {
          lines.push(`\n**${script.metadata.display_name}**`)
          lines.push(`- 名称: ${script.metadata.name}`)
          lines.push(`- 类型: ${script.type}`)
          lines.push(`- 描述: ${script.metadata.description}`)

          if (script.metadata.keywords && script.metadata.keywords.length > 0) {
            lines.push(`- 关键词: ${script.metadata.keywords.join(', ')}`)
          }

          if (script.metadata.parameters && script.metadata.parameters.length > 0) {
            lines.push(`- 参数:`)
            script.metadata.parameters.forEach(p => {
              const req = p.required ? '必填' : '可选'
              lines.push(`  - ${p.name} (${p.type}, ${req}): ${p.description}`)
            })
          }

          lines.push(`- 文件: ${script.filePath}`)
        }
      }

      log.info({ agentName, count: scripts.length }, 'Listed scripts')

      return {
        success: true,
        output: lines.join('\n')
      }
    } catch (err: any) {
      log.error({ err }, 'Failed to list scripts')
      return {
        success: false,
        output: `列出脚本失败: ${err.message}`
      }
    }
  }
}
