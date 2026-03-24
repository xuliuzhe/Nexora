/**
 * 统一的 YAML frontmatter 解析/序列化工具
 *
 * 使用 `yaml` 库支持嵌套对象（如 personality），
 * 替代 SkillLoader 中手写的简单解析器。
 */

import { parse as yamlParse, stringify as yamlStringify } from 'yaml'

export interface FrontmatterResult<T> {
  frontmatter: T
  content: string
}

/**
 * 将包含 YAML frontmatter 的 Markdown 文件拆分并解析。
 *
 * 格式：
 * ```
 * ---
 * key: value
 * ---
 * body content...
 * ```
 */
export function parseFrontmatterFile<T = Record<string, unknown>>(raw: string): FrontmatterResult<T> {
  const lines = raw.split('\n')

  if (lines[0].trim() !== '---') {
    throw new Error('File does not start with YAML frontmatter (expected --- on first line)')
  }

  let closingIndex = -1
  for (let i = 1; i < lines.length; i++) {
    if (lines[i].trim() === '---') {
      closingIndex = i
      break
    }
  }

  if (closingIndex === -1) {
    throw new Error('YAML frontmatter is not closed (missing closing ---)')
  }

  const frontmatterText = lines.slice(1, closingIndex).join('\n')
  const content = lines.slice(closingIndex + 1).join('\n')

  const frontmatter = yamlParse(frontmatterText) as T

  return { frontmatter, content }
}

/**
 * 将对象和 Markdown body 序列化为带 frontmatter 的文件内容。
 */
export function serializeFrontmatterFile(data: Record<string, unknown>, body: string): string {
  const yamlStr = yamlStringify(data, { lineWidth: 120 }).trimEnd()
  return `---\n${yamlStr}\n---\n\n${body}\n`
}
