/**
 * ScriptLoader - 从 Agent 的 scripts/ 目录加载脚本
 */

import fs from 'fs'
import path from 'path'
import { parse as yamlParse } from 'yaml'
import type { Script, ScriptMetadata } from './types'
import { createChildLogger } from '../logger'

const log = createChildLogger('script-loader')

export class ScriptLoader {
  private scripts: Script[] = []
  private scriptsByAgent: Map<string, Script[]> = new Map()

  /**
   * 从指定目录加载所有 Agent 的脚本
   */
  loadAllFromDirectory(agentsRootPath: string): void {
    this.scripts = []
    this.scriptsByAgent.clear()

    log.info({ agentsRootPath, exists: fs.existsSync(agentsRootPath) }, 'Loading scripts from directory')

    if (!fs.existsSync(agentsRootPath)) {
      log.warn({ agentsRootPath }, 'Agents root path does not exist')
      return
    }

    this.scanAgentDirectory(agentsRootPath)
    log.info({ count: this.scripts.length }, 'Scripts loaded from directory')
  }

  /**
   * 递归扫描 Agent 目录
   */
  private scanAgentDirectory(dirPath: string, agentName?: string): void {
    const entries = fs.readdirSync(dirPath, { withFileTypes: true })

    log.debug({ dirPath, entryCount: entries.length }, 'Scanning directory')

    // 检查当前目录是否是 Agent 目录（包含 profile.md）
    const hasProfile = entries.some(e => e.isFile() && e.name === 'profile.md')
    if (hasProfile) {
      // 这是一个 Agent 目录
      const currentAgentName = agentName || path.basename(dirPath)
      log.debug({ dirPath, agentName: currentAgentName }, 'Found agent directory')
      this.loadScriptsFromAgent(dirPath, currentAgentName)
    }

    // 递归处理子目录
    for (const entry of entries) {
      if (entry.isDirectory()) {
        const subPath = path.join(dirPath, entry.name)
        // subordinates 目录继续递归
        if (entry.name === 'subordinates') {
          this.scanAgentDirectory(subPath, agentName)
        } else if (!hasProfile) {
          // 如果当前不是 Agent 目录，继续向下查找
          this.scanAgentDirectory(subPath, agentName)
        }
      }
    }
  }

  /**
   * 从单个 Agent 目录加载脚本
   */
  private loadScriptsFromAgent(agentDir: string, agentName: string): void {
    const scriptsDir = path.join(agentDir, 'scripts')
    log.debug({ agentDir, agentName, scriptsDir, exists: fs.existsSync(scriptsDir) }, 'Loading scripts for agent')

    if (!fs.existsSync(scriptsDir)) {
      return
    }

    const files = fs.readdirSync(scriptsDir)
    log.debug({ agentName, files }, 'Found script files')
    const agentScripts: Script[] = []

    for (const file of files) {
      const filePath = path.join(scriptsDir, file)
      const stat = fs.statSync(filePath)

      if (!stat.isFile()) continue

      try {
        const script = this.loadScriptFile(filePath, agentName)
        if (script) {
          this.scripts.push(script)
          agentScripts.push(script)
        }
      } catch (err: any) {
        log.warn({ err, filePath }, 'Failed to load script')
      }
    }

    if (agentScripts.length > 0) {
      this.scriptsByAgent.set(agentName, agentScripts)
      log.info({ agentName, count: agentScripts.length }, 'Scripts loaded for agent')
    }
  }

  /**
   * 加载单个脚本文件
   */
  private loadScriptFile(filePath: string, agentName: string): Script | null {
    const ext = path.extname(filePath).toLowerCase()
    let scriptType: 'javascript' | 'shell' | 'python' | null = null

    if (ext === '.js' || ext === '.mjs') {
      scriptType = 'javascript'
    } else if (ext === '.sh' || ext === '.bash') {
      scriptType = 'shell'
    } else if (ext === '.py') {
      scriptType = 'python'
    } else {
      log.debug({ filePath }, 'Unsupported script type, skipping')
      return null
    }

    const content = fs.readFileSync(filePath, 'utf-8')
    const metadata = this.parseScriptMetadata(content, scriptType)

    if (!metadata) {
      log.warn({ filePath }, 'Failed to parse script metadata')
      return null
    }

    // 默认启用
    if (metadata.enabled === undefined) {
      metadata.enabled = true
    }

    // 如果禁用，跳过
    if (!metadata.enabled) {
      log.debug({ filePath, name: metadata.name }, 'Script is disabled, skipping')
      return null
    }

    return {
      metadata,
      type: scriptType,
      filePath,
      content,
      agentName
    }
  }

  /**
   * 解析脚本元数据
   */
  private parseScriptMetadata(content: string, scriptType: 'javascript' | 'shell' | 'python'): ScriptMetadata | null {
    let frontmatterContent = ''

    if (scriptType === 'javascript') {
      // JavaScript: 从 /* --- ... --- */ 中提取
      const match = content.match(/\/\*\s*---\s*([\s\S]*?)\s*---\s*\*\//)
      if (match) {
        frontmatterContent = match[1]
      }
    } else if (scriptType === 'shell') {
      // Shell: 从注释行 # --- ... # --- 中提取
      const lines = content.split('\n')
      let inFrontmatter = false
      const fmLines: string[] = []

      for (const line of lines) {
        const trimmed = line.trim()
        if (trimmed === '# ---') {
          if (inFrontmatter) {
            // 结束
            break
          } else {
            // 开始
            inFrontmatter = true
            continue
          }
        }
        if (inFrontmatter && trimmed.startsWith('#')) {
          // 移除开头的 #
          fmLines.push(trimmed.slice(1).trim())
        }
      }
      frontmatterContent = fmLines.join('\n')
    } else if (scriptType === 'python') {
      // Python: 从 """ --- ... --- """ 或 ''' --- ... --- ''' 中提取
      const match = content.match(/(?:"""|''')[\s]*---\s*([\s\S]*?)\s*---[\s]*(?:"""|''')/)
      if (match) {
        frontmatterContent = match[1]
      }
    }

    if (!frontmatterContent) {
      return null
    }

    try {
      const metadata = yamlParse(frontmatterContent) as ScriptMetadata
      return metadata
    } catch (err: any) {
      log.warn({ err }, 'Failed to parse frontmatter YAML')
      return null
    }
  }

  /**
   * 获取所有脚本
   */
  getAllScripts(): Script[] {
    return this.scripts
  }

  /**
   * 根据 Agent 名称获取脚本
   */
  getScriptsByAgent(agentName: string): Script[] {
    return this.scriptsByAgent.get(agentName) || []
  }

  /**
   * 根据脚本名称获取脚本
   */
  getScriptByName(agentName: string, scriptName: string): Script | undefined {
    const agentScripts = this.getScriptsByAgent(agentName)
    return agentScripts.find(s => s.metadata.name === scriptName)
  }
}
