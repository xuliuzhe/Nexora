import { readFile, writeFile, appendFile, readdir, stat, mkdir } from 'fs/promises'
import { dirname } from 'path'
import type { ToolExecutor, ToolContext, ToolResult } from '../types'
import type { ToolDefinition } from '../../llm/types'

const MAX_OUTPUT_LENGTH = 8000

export class FileOperationTool implements ToolExecutor {
  readonly definition: ToolDefinition = {
    type: 'function',
    function: {
      name: 'file_operation',
      description: '文件系统操作：读取、写入、追加、列目录。',
      parameters: {
        type: 'object',
        properties: {
          operation: { type: 'string', enum: ['read', 'write', 'append', 'list'], description: '操作类型' },
          path: { type: 'string', description: '文件或目录路径' },
          content: { type: 'string', description: '写入/追加的内容（read/list 时忽略）' },
          encoding: { type: 'string', description: '编码，默认 utf-8' }
        },
        required: ['operation', 'path']
      }
    }
  }

  async execute(args: Record<string, unknown>, context: ToolContext): Promise<ToolResult> {
    const operation = String(args.operation ?? '')
    const filePath = String(args.path ?? '')
    const content = String(args.content ?? '')
    const encoding = (args.encoding as BufferEncoding) ?? 'utf-8'

    try {
      switch (operation) {
        case 'read': return await this.readOp(filePath, encoding)
        case 'write': return await this.writeOp(filePath, content, encoding)
        case 'append': return await this.appendOp(filePath, content, encoding)
        case 'list': return await this.listOp(filePath)
        default: return { success: false, output: `不支持的操作: ${operation}` }
      }
    } catch (err: any) {
      return { success: false, output: `文件操作失败: ${err.message}` }
    }
  }

  private async readOp(filePath: string, encoding: BufferEncoding): Promise<ToolResult> {
    let content = await readFile(filePath, { encoding })
    let truncated = false
    if (content.length > MAX_OUTPUT_LENGTH) {
      content = content.slice(0, MAX_OUTPUT_LENGTH) + '\n...[内容已截断]'
      truncated = true
    }
    return { success: true, output: content, truncated }
  }

  private async writeOp(filePath: string, content: string, encoding: BufferEncoding): Promise<ToolResult> {
    await mkdir(dirname(filePath), { recursive: true })
    await writeFile(filePath, content, { encoding })
    return { success: true, output: `已写入 ${content.length} 字符到 ${filePath}` }
  }

  private async appendOp(filePath: string, content: string, encoding: BufferEncoding): Promise<ToolResult> {
    await appendFile(filePath, content, { encoding })
    return { success: true, output: `已追加 ${content.length} 字符到 ${filePath}` }
  }

  private async listOp(dirPath: string): Promise<ToolResult> {
    const entries = await readdir(dirPath, { withFileTypes: true })
    const lines = await Promise.all(entries.map(async (entry) => {
      const type = entry.isDirectory() ? '[DIR]' : '[FILE]'
      let size = ''
      if (!entry.isDirectory()) {
        try {
          const s = await stat(`${dirPath}/${entry.name}`)
          size = ` (${s.size} bytes)`
        } catch { /* ignore */ }
      }
      return `${type} ${entry.name}${size}`
    }))
    return { success: true, output: lines.join('\n') }
  }
}
