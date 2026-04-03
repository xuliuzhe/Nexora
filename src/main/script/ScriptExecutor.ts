/**
 * ScriptExecutor - 执行不同类型的脚本
 */

import { spawn } from 'child_process'
import path from 'path'
import type { Script, ScriptExecutionParams, ScriptExecutionResult } from './types'
import { createChildLogger } from '../logger'

const log = createChildLogger('script-executor')

export class ScriptExecutor {
  /**
   * 执行脚本
   */
  async execute(
    script: Script,
    params: ScriptExecutionParams = {},
    workingDir?: string
  ): Promise<ScriptExecutionResult> {
    const startTime = Date.now()

    log.info({
      scriptName: script.metadata.name,
      scriptType: script.type,
      params
    }, 'Executing script')

    try {
      let result: ScriptExecutionResult

      switch (script.type) {
        case 'javascript':
          result = await this.executeJavaScript(script, params, workingDir)
          break
        case 'shell':
          result = await this.executeShell(script, params, workingDir)
          break
        case 'python':
          result = await this.executePython(script, params, workingDir)
          break
        default:
          throw new Error(`Unsupported script type: ${script.type}`)
      }

      result.executionTime = Date.now() - startTime
      log.info({
        scriptName: script.metadata.name,
        success: result.success,
        executionTime: result.executionTime
      }, 'Script execution completed')

      return result
    } catch (err: any) {
      const executionTime = Date.now() - startTime
      log.error({ err, scriptName: script.metadata.name }, 'Script execution failed')

      return {
        success: false,
        error: err.message,
        executionTime
      }
    }
  }

  /**
   * 执行 JavaScript 脚本
   */
  private async executeJavaScript(
    script: Script,
    params: ScriptExecutionParams,
    workingDir?: string
  ): Promise<ScriptExecutionResult> {
    try {
      // 动态加载模块
      const scriptPath = script.filePath

      // 清除缓存（支持热重载）
      delete require.cache[require.resolve(scriptPath)]

      const module = require(scriptPath)
      const fn = typeof module === 'function' ? module : module.default

      if (typeof fn !== 'function') {
        throw new Error('Script must export a function')
      }

      // 执行函数
      const output = await fn(params)

      return {
        success: true,
        output,
        executionTime: 0 // 会在上层设置
      }
    } catch (err: any) {
      return {
        success: false,
        error: err.message,
        executionTime: 0
      }
    }
  }

  /**
   * 执行 Shell 脚本
   */
  private async executeShell(
    script: Script,
    params: ScriptExecutionParams,
    workingDir?: string
  ): Promise<ScriptExecutionResult> {
    return this.executeCommand(
      'bash',
      [script.filePath, ...this.paramsToArgs(params)],
      workingDir,
      script.metadata.timeout
    )
  }

  /**
   * 执行 Python 脚本
   */
  private async executePython(
    script: Script,
    params: ScriptExecutionParams,
    workingDir?: string
  ): Promise<ScriptExecutionResult> {
    return this.executeCommand(
      'python3',
      [script.filePath, ...this.paramsToArgs(params)],
      workingDir,
      script.metadata.timeout
    )
  }

  /**
   * 执行命令行程序
   */
  private async executeCommand(
    command: string,
    args: string[],
    workingDir?: string,
    timeout?: number
  ): Promise<ScriptExecutionResult> {
    return new Promise((resolve) => {
      const cwd = workingDir || process.cwd()
      const child = spawn(command, args, { cwd, shell: true })

      let stdout = ''
      let stderr = ''
      let timeoutHandle: NodeJS.Timeout | null = null

      child.stdout.on('data', (data) => {
        stdout += data.toString()
      })

      child.stderr.on('data', (data) => {
        stderr += data.toString()
      })

      child.on('close', (code) => {
        if (timeoutHandle) {
          clearTimeout(timeoutHandle)
        }

        resolve({
          success: code === 0,
          output: stdout,
          error: stderr || undefined,
          exitCode: code ?? undefined,
          executionTime: 0
        })
      })

      child.on('error', (err) => {
        if (timeoutHandle) {
          clearTimeout(timeoutHandle)
        }

        resolve({
          success: false,
          error: err.message,
          executionTime: 0
        })
      })

      // 设置超时
      if (timeout && timeout > 0) {
        timeoutHandle = setTimeout(() => {
          child.kill('SIGTERM')
          resolve({
            success: false,
            error: `Script execution timeout after ${timeout}ms`,
            executionTime: 0
          })
        }, timeout)
      }
    })
  }

  /**
   * 将参数对象转换为命令行参数
   */
  private paramsToArgs(params: ScriptExecutionParams): string[] {
    const args: string[] = []

    for (const [key, value] of Object.entries(params)) {
      if (value !== undefined && value !== null) {
        args.push(`--${key}`)
        args.push(String(value))
      }
    }

    return args
  }

  /**
   * 验证参数是否满足脚本要求
   */
  validateParams(script: Script, params: ScriptExecutionParams): { valid: boolean; errors: string[] } {
    const errors: string[] = []

    if (!script.metadata.parameters) {
      return { valid: true, errors: [] }
    }

    for (const param of script.metadata.parameters) {
      const value = params[param.name]

      // 检查必填参数
      if (param.required && (value === undefined || value === null)) {
        errors.push(`Missing required parameter: ${param.name}`)
        continue
      }

      // 检查类型
      if (value !== undefined && value !== null) {
        const actualType = Array.isArray(value) ? 'array' : typeof value
        if (actualType !== param.type && param.type !== 'object') {
          errors.push(`Parameter ${param.name} expects type ${param.type}, got ${actualType}`)
        }
      }
    }

    return {
      valid: errors.length === 0,
      errors
    }
  }
}
