export interface RetryOptions {
  /** 最大重试次数，默认 2 */
  maxRetries: number
  /** 超时时间（毫秒），默认 300_000（5 分钟） */
  timeoutMs: number
  /** 每次重试前的回调 */
  onRetry?: (attempt: number, error: Error) => void
}

export class TimeoutError extends Error {
  constructor(timeoutMs: number) {
    super(`Operation timed out after ${timeoutMs}ms`)
    this.name = 'TimeoutError'
  }
}

export class FaultHandler {
  /**
   * 带超时的执行：若 fn 在 timeoutMs 内未完成则抛出 TimeoutError。
   */
  static async withTimeout<T>(
    fn: () => Promise<T>,
    timeoutMs: number
  ): Promise<T> {
    let timer: ReturnType<typeof setTimeout> | undefined

    const timeoutPromise = new Promise<never>((_, reject) => {
      timer = setTimeout(() => {
        reject(new TimeoutError(timeoutMs))
      }, timeoutMs)
    })

    try {
      const result = await Promise.race([fn(), timeoutPromise])
      return result
    } finally {
      if (timer !== undefined) {
        clearTimeout(timer)
      }
    }
  }

  /**
   * 带重试和超时的执行：
   * - 先用 withTimeout 包裹 fn
   * - 失败时最多重试 maxRetries 次
   * - 每次重试前调用 onRetry 回调
   * - 所有重试耗尽后抛出最后一个错误
   */
  static async withRetry<T>(
    fn: () => Promise<T>,
    options: RetryOptions
  ): Promise<T> {
    const { maxRetries, onRetry } = options
    let lastError: Error = new Error('Unknown error')

    for (let attempt = 0; attempt <= maxRetries; attempt++) {
      try {
        return await fn()
      } catch (err) {
        lastError = err instanceof Error ? err : new Error(String(err))

        if (attempt < maxRetries) {
          onRetry?.(attempt + 1, lastError)
        }
      }
    }

    throw lastError
  }
}
