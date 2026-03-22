import type { LLMMessage } from '../llm/types'

export class ShortTermMemory {
  private messages: LLMMessage[] = []
  private maxTokenEstimate: number

  constructor(maxTokens = 8000) {
    this.maxTokenEstimate = maxTokens
  }

  add(message: LLMMessage): void {
    this.messages.push(message)
    this.trim()
  }

  getMessages(): LLMMessage[] {
    return [...this.messages]
  }

  getRecentMessages(count: number): LLMMessage[] {
    return this.messages.slice(-count)
  }

  clear(): void {
    this.messages = []
  }

  private trim(): void {
    let totalChars = this.messages.reduce((sum, m) => sum + m.content.length, 0)
    while (totalChars > this.maxTokenEstimate * 2 && this.messages.length > 2) {
      const removed = this.messages.shift()!
      totalChars -= removed.content.length
    }
  }
}
