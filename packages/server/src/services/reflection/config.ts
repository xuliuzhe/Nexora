// ---------------------------------------------------------------------------
// ReflectionConfig - 反思服务配置
// ---------------------------------------------------------------------------

export interface ReflectionConfig {
  /** 是否启用反思 */
  enabled: boolean

  /** Memory 反思配置 */
  memory: {
    /** 触发间隔（交互次数） */
    turnInterval: number
    /** 最小触发间隔（秒） */
    minIntervalSeconds: number
  }

  /** Skill 提取配置 */
  skill: {
    /** 触发间隔（工具调用次数） */
    toolCallInterval: number
    /** 最小触发间隔（秒） */
    minIntervalSeconds: number
    /** 是否仅在任务模式下提取 */
    taskModeOnly: boolean
  }
}

// ---------------------------------------------------------------------------
// 默认配置
// ---------------------------------------------------------------------------

export const DEFAULT_REFLECTION_CONFIG: ReflectionConfig = {
  enabled: true,
  memory: {
    turnInterval: 5, // 每 5 次交互反思一次
    minIntervalSeconds: 300, // 最少间隔 5 分钟
  },
  skill: {
    toolCallInterval: 10, // 每 10 次工具调用考虑提取
    minIntervalSeconds: 600, // 最少间隔 10 分钟
    taskModeOnly: true, // 仅任务模式下提取
  },
}
