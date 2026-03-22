import { describe, it, expect } from 'vitest'
import { RunCommandTool } from '../../../src/main/tool/builtin/RunCommandTool'

describe('RunCommandTool', () => {
  const tool = new RunCommandTool()

  it('should have correct definition', () => {
    expect(tool.definition.function.name).toBe('run_command')
    expect(tool.definition.type).toBe('function')
  })

  it('should execute a simple echo command', async () => {
    const result = await tool.execute(
      { command: 'echo hello' },
      { workingDir: process.cwd(), timeout: 5000 }
    )
    expect(result.success).toBe(true)
    expect(result.output).toContain('hello')
  })

  it('should return failure for invalid command', async () => {
    const result = await tool.execute(
      { command: 'nonexistent_command_xyz_123' },
      { workingDir: process.cwd(), timeout: 5000 }
    )
    expect(result.success).toBe(false)
  })

  it('should respect timeout', async () => {
    const command = process.platform === 'win32' ? 'ping -n 100 127.0.0.1' : 'sleep 100'
    const result = await tool.execute(
      { command },
      { workingDir: process.cwd(), timeout: 500 }
    )
    expect(result.success).toBe(false)
    expect(result.output).toContain('超时')
  })

  it('should include exit code in output', async () => {
    const command = process.platform === 'win32' ? 'cmd /c exit 42' : 'bash -c "exit 42"'
    const result = await tool.execute(
      { command },
      { workingDir: process.cwd(), timeout: 5000 }
    )
    expect(result.success).toBe(false)
    expect(result.output).toContain('42')
  })

  it('should truncate long output', async () => {
    const command = process.platform === 'win32'
      ? 'powershell -Command "\'x\' * 10000"'
      : 'python3 -c "print(\'x\' * 10000)"'
    const result = await tool.execute(
      { command },
      { workingDir: process.cwd(), timeout: 5000 }
    )
    expect(result.output.length).toBeLessThanOrEqual(8200)
    if (result.output.length > 8000) {
      expect(result.truncated).toBe(true)
    }
  })
})
