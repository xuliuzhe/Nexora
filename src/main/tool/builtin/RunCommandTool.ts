import { spawn, execSync } from 'child_process'
import type { ToolExecutor, ToolContext, ToolResult } from '../types'
import type { ToolDefinition } from '../../llm/types'

const MAX_OUTPUT_LENGTH = 8000

function killProcessTree(pid: number): void {
  try {
    if (process.platform === 'win32') {
      execSync(`taskkill /F /T /PID ${pid}`, { stdio: 'ignore' })
    } else {
      process.kill(-pid, 'SIGKILL')
    }
  } catch {
    // ignore errors — process may already be dead
  }
}

export class RunCommandTool implements ToolExecutor {
  readonly definition: ToolDefinition = {
    type: 'function',
    function: {
      name: 'run_command',
      description: '在系统 shell 中执行命令。可用于安装依赖、运行脚本、git 操作等。',
      parameters: {
        type: 'object',
        properties: {
          command: { type: 'string', description: '要执行的 shell 命令' },
          workingDir: { type: 'string', description: '工作目录（可选，默认项目根目录）' }
        },
        required: ['command']
      }
    }
  }

  async execute(args: Record<string, unknown>, context: ToolContext): Promise<ToolResult> {
    const command = String(args.command ?? '')
    const cwd = String(args.workingDir ?? context.workingDir)
    const timeout = context.timeout ?? 30_000

    return new Promise((resolve) => {
      let output = ''
      let killed = false

      const shell = process.platform === 'win32' ? 'cmd' : '/bin/sh'
      const shellFlag = process.platform === 'win32' ? '/c' : '-c'
      const child = spawn(shell, [shellFlag, command], { cwd })

      let resolved = false
      const safeResolve = (result: ToolResult): void => {
        if (!resolved) {
          resolved = true
          resolve(result)
        }
      }

      const timer = setTimeout(() => {
        killed = true
        if (child.pid != null) {
          killProcessTree(child.pid)
        } else {
          child.kill()
        }
        // Fallback: if close event never fires after kill, resolve after grace period
        setTimeout(() => {
          safeResolve({ success: false, output: `命令执行超时 (${timeout / 1000}s): ${command}` })
        }, 2000)
      }, timeout)

      child.stdout?.on('data', (data: Buffer) => { output += data.toString() })
      child.stderr?.on('data', (data: Buffer) => { output += data.toString() })

      child.on('close', (code) => {
        clearTimeout(timer)

        if (killed) {
          safeResolve({ success: false, output: `命令执行超时 (${timeout / 1000}s): ${command}` })
          return
        }

        let truncated = false
        if (output.length > MAX_OUTPUT_LENGTH) {
          output = output.slice(0, MAX_OUTPUT_LENGTH) + '\n...[输出已截断]'
          truncated = true
        }

        const exitCode = code ?? 0
        const prefix = `[exit code: ${exitCode}]\n`
        safeResolve({
          success: exitCode === 0,
          output: prefix + output,
          truncated
        })
      })

      child.on('error', (err) => {
        clearTimeout(timer)
        safeResolve({ success: false, output: `命令执行失败: ${err.message}` })
      })
    })
  }
}
