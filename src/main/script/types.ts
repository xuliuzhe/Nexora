/**
 * Script system types
 */

/** 脚本参数定义 */
export interface ScriptParameter {
  name: string
  type: 'string' | 'number' | 'boolean' | 'object' | 'array'
  description: string
  required: boolean
  default?: any
}

/** 脚本元数据 */
export interface ScriptMetadata {
  /** 脚本唯一标识 */
  name: string
  /** 显示名称 */
  display_name: string
  /** 描述 */
  description: string
  /** 触发关键词 */
  keywords: string[]
  /** 参数定义 */
  parameters?: ScriptParameter[]
  /** 输出类型 */
  output_type?: 'text' | 'json' | 'file'
  /** 是否启用 */
  enabled?: boolean
  /** 超时时间（毫秒） */
  timeout?: number
}

/** 脚本完整信息 */
export interface Script {
  /** 元数据 */
  metadata: ScriptMetadata
  /** 脚本类型 */
  type: 'javascript' | 'shell' | 'python'
  /** 文件路径 */
  filePath: string
  /** 脚本内容 */
  content: string
  /** 所属 Agent */
  agentName: string
}

/** 脚本执行参数 */
export interface ScriptExecutionParams {
  [key: string]: any
}

/** 脚本执行结果 */
export interface ScriptExecutionResult {
  success: boolean
  output?: any
  error?: string
  exitCode?: number
  executionTime: number
}

/** 脚本匹配结果 */
export interface ScriptMatch {
  script: Script
  score: number
  reason: string
}
