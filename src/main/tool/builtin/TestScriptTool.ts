/**
 * TestScriptTool - 测试脚本是否能正常执行
 */

import type { ToolExecutor, ToolContext, ToolResult } from '../types'
import type { ToolDefinition } from '../../llm/types'
import type { ScriptLoader } from '../../script/ScriptLoader'
import { ScriptExecutor } from '../../script/ScriptExecutor'
import { createChildLogger } from '../../logger'

const log = createChildLogger('test-script-tool')

export interface TestScriptParams {
  agentName: string
  scriptName: string
  testParams?: Record<string, any>  // 测试参数
}

export class TestScriptTool implements ToolExecutor {
  readonly definition: ToolDefinition = {
    type: 'function',
    function: {
      name: 'test_script',
      description: '测试指定脚本是否能正常执行。可以提供测试参数。',
      parameters: {
        type: 'object',
        properties: {
          agentName: { type: 'string', description: 'Agent 名称' },
          scriptName: { type: 'string', description: '脚本名称' },
          testParams: { type: 'object', description: '测试参数（可选）' }
        },
        required: ['agentName', 'scriptName']
      }
    }
  }

  private scriptExecutor = new ScriptExecutor()

  constructor(private scriptLoader: ScriptLoader) {}

  async execute(args: Record<string, unknown>, context: ToolContext): Promise<ToolResult> {
    try {
      const { agentName, scriptName, testParams = {} } = args as any as TestScriptParams

      if (!agentName || !scriptName) {
        return {
          success: false,
          output: '缺少必需参数：agentName, scriptName'
        }
      }

      // 查找脚本
      const script = this.scriptLoader.getScriptByName(agentName, scriptName)
      if (!script) {
        return {
          success: false,
          output: `未找到脚本: ${agentName}/${scriptName}`
        }
      }

      log.info({ agentName, scriptName, testParams }, 'Testing script')

      // 验证参数
      const validation = this.scriptExecutor.validateParams(script, testParams)
      if (!validation.valid) {
        return {
          success: false,
          output: `参数验证失败:\n${validation.errors.join('\n')}`
        }
      }

      // 执行脚本
      const result = await this.scriptExecutor.execute(script, testParams)

      const output: string[] = []
      output.push(`## 测试结果\n`)
      output.push(`**脚本**: ${script.metadata.display_name}`)
      output.push(`**状态**: ${result.success ? '✅ 成功' : '❌ 失败'}`)
      output.push(`**执行时间**: ${result.executionTime}ms\n`)

      if (result.success) {
        output.push('**输出**:')
        if (script.metadata.output_type === 'json') {
          output.push('```json')
          output.push(typeof result.output === 'string'
            ? result.output
            : JSON.stringify(result.output, null, 2))
          output.push('```')
        } else {
          output.push('```')
          output.push(String(result.output || ''))
          output.push('```')
        }
      } else {
        output.push(`**错误**: ${result.error}`)
        if (result.exitCode !== undefined) {
          output.push(`**退出码**: ${result.exitCode}`)
        }
      }

      log.info({ agentName, scriptName, success: result.success }, 'Script test completed')

      return {
        success: true,
        output: output.join('\n')
      }
    } catch (err: any) {
      log.error({ err }, 'Failed to test script')
      return {
        success: false,
        output: `测试脚本失败: ${err.message}`
      }
    }
  }
}
