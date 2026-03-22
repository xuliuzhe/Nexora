import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import { FileOperationTool } from '../../../src/main/tool/builtin/FileOperationTool'
import { mkdtempSync, rmSync } from 'fs'
import { join } from 'path'
import { tmpdir } from 'os'
import { writeFileSync, mkdirSync } from 'fs'

describe('FileOperationTool', () => {
  const tool = new FileOperationTool()
  let tempDir: string

  beforeAll(() => {
    tempDir = mkdtempSync(join(tmpdir(), 'nexora-test-'))
  })

  afterAll(() => {
    rmSync(tempDir, { recursive: true, force: true })
  })

  it('should have correct definition', () => {
    expect(tool.definition.function.name).toBe('file_operation')
  })

  it('should write and read a file', async () => {
    const filePath = join(tempDir, 'test.txt')
    const writeResult = await tool.execute(
      { operation: 'write', path: filePath, content: 'hello world' },
      { workingDir: tempDir }
    )
    expect(writeResult.success).toBe(true)

    const readResult = await tool.execute(
      { operation: 'read', path: filePath },
      { workingDir: tempDir }
    )
    expect(readResult.success).toBe(true)
    expect(readResult.output).toContain('hello world')
  })

  it('should append to a file', async () => {
    const filePath = join(tempDir, 'append.txt')
    await tool.execute(
      { operation: 'write', path: filePath, content: 'line1\n' },
      { workingDir: tempDir }
    )
    await tool.execute(
      { operation: 'append', path: filePath, content: 'line2\n' },
      { workingDir: tempDir }
    )
    const result = await tool.execute(
      { operation: 'read', path: filePath },
      { workingDir: tempDir }
    )
    expect(result.output).toContain('line1')
    expect(result.output).toContain('line2')
  })

  it('should list directory contents', async () => {
    writeFileSync(join(tempDir, 'a.txt'), 'a')
    mkdirSync(join(tempDir, 'subdir'), { recursive: true })
    const result = await tool.execute(
      { operation: 'list', path: tempDir },
      { workingDir: tempDir }
    )
    expect(result.success).toBe(true)
    expect(result.output).toContain('a.txt')
    expect(result.output).toContain('subdir')
  })

  it('should auto-create parent directories on write', async () => {
    const filePath = join(tempDir, 'deep', 'nested', 'file.txt')
    const result = await tool.execute(
      { operation: 'write', path: filePath, content: 'deep content' },
      { workingDir: tempDir }
    )
    expect(result.success).toBe(true)
    const readResult = await tool.execute(
      { operation: 'read', path: filePath },
      { workingDir: tempDir }
    )
    expect(readResult.output).toContain('deep content')
  })

  it('should return error for reading nonexistent file', async () => {
    const result = await tool.execute(
      { operation: 'read', path: join(tempDir, 'nope.txt') },
      { workingDir: tempDir }
    )
    expect(result.success).toBe(false)
  })

  it('should return error for unknown operation', async () => {
    const result = await tool.execute(
      { operation: 'delete', path: '/tmp/x' },
      { workingDir: tempDir }
    )
    expect(result.success).toBe(false)
    expect(result.output).toContain('不支持')
  })
})
