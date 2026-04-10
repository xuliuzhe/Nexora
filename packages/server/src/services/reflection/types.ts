import type { AgentConfig, Message } from "@nexora/shared"

// ---------------------------------------------------------------------------
// ReflectionContext - 传递给反思服务的上下文
// ---------------------------------------------------------------------------

export interface ReflectionContext {
  /** Agent 目录名 */
  agentName: string
  /** Agent 配置 */
  agentConfig: AgentConfig
  /** Agent 的 memoryDir 路径 */
  memoryDir: string
  /** 本次执行的消息历史（最近 N 条） */
  messages: Message[]
  /** 本次执行结果文本 */
  responseText: string
  /** 是否是任务模式 */
  isTask: boolean
  /** 是否是委托任务 */
  isDelegation: boolean
  /** 当前频道 ID */
  channelId: string
  /** 项目目录 */
  projectDir?: string
}

// ---------------------------------------------------------------------------
// ReflectionTriggerState - 每个 Agent 的触发状态（会话级）
// ---------------------------------------------------------------------------

export interface ReflectionTriggerState {
  /** Agent 累计交互次数 */
  turnCount: number
  /** 累计工具调用次数（预留，SDK 目前不返回） */
  toolCallCount: number
  /** 上次 Memory 反思时间 */
  lastMemoryReflectionAt?: string
  /** 上次 Skill 提取时间 */
  lastSkillExtractionAt?: string
}

// ---------------------------------------------------------------------------
// ReflectionResult - 反思执行结果
// ---------------------------------------------------------------------------

export interface ReflectionResult {
  /** 是否执行了 Memory 反思 */
  memoryReflected: boolean
  /** 写入的 Memory 条目 */
  memoryEntry?: string
  /** 是否执行了 Skill 提取 */
  skillExtracted: boolean
  /** 提取的 Skill 名称 */
  skillName?: string
  /** 错误信息（如果有） */
  error?: string
}

/** 反思类型 */
export type ReflectionType = "memory" | "skill" | "both"
