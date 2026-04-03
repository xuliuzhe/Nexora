/**
 * ScriptMatcher - 根据用户意图匹配最合适的脚本
 */

import type { Script, ScriptMatch } from './types'
import { createChildLogger } from '../logger'

const log = createChildLogger('script-matcher')

export class ScriptMatcher {
  /**
   * 根据用户输入匹配脚本
   *
   * @param userInput 用户输入的文本
   * @param availableScripts 可用的脚本列表
   * @param threshold 最低匹配分数阈值（0-1），默认 0.3
   * @returns 匹配的脚本列表，按分数降序排列
   */
  matchScripts(
    userInput: string,
    availableScripts: Script[],
    threshold = 0.3
  ): ScriptMatch[] {
    const matches: ScriptMatch[] = []

    for (const script of availableScripts) {
      const { score, exactKeywordCount } = this.calculateMatchScore(userInput, script)

      if (score >= threshold) {
        matches.push({
          script,
          score,
          reason: this.generateMatchReason(userInput, script, score),
          exactKeywordCount // 用于排序
        } as any)
      }
    }

    // 按分数降序排列，分数相同时按精确匹配关键词数量排序
    matches.sort((a, b) => {
      if (Math.abs(b.score - a.score) < 0.01) {
        // 分数几乎相同，比较精确匹配数量
        return ((b as any).exactKeywordCount || 0) - ((a as any).exactKeywordCount || 0)
      }
      return b.score - a.score
    })

    log.debug({ userInput, matchCount: matches.length }, 'Script matching completed')
    return matches
  }

  /**
   * 计算匹配分数（0-1）
   * @returns { score, exactKeywordCount } 分数和精确匹配的关键词数量
   */
  private calculateMatchScore(userInput: string, script: Script): { score: number; exactKeywordCount: number } {
    const input = userInput.toLowerCase()
    const { metadata } = script

    let score = 0
    let exactKeywordCount = 0
    const weights = {
      exactName: 0.5,        // 脚本名称完全匹配
      partialName: 0.3,      // 脚本名称部分匹配
      exactKeyword: 0.4,     // 关键词完全匹配
      partialKeyword: 0.2,   // 关键词部分匹配
      description: 0.15      // 描述匹配
    }

    // 1. 检查脚本名称匹配
    const scriptName = metadata.name.toLowerCase()
    const displayName = metadata.display_name.toLowerCase()

    if (input.includes(scriptName) || input.includes(displayName)) {
      score += weights.exactName
    } else if (scriptName.includes(input) || displayName.includes(input)) {
      score += weights.partialName
    }

    // 2. 检查关键词匹配（只使用精确匹配，不用模糊匹配）
    if (metadata.keywords && metadata.keywords.length > 0) {
      let keywordMatchScore = 0
      let keywordMatchCount = 0

      for (const keyword of metadata.keywords) {
        const kw = keyword.toLowerCase()

        if (input.includes(kw)) {
          // 完全包含关键词
          keywordMatchScore += weights.exactKeyword
          keywordMatchCount++
          exactKeywordCount++
        }
      }

      // 如果匹配多个关键词，增加权重
      if (keywordMatchCount > 1) {
        keywordMatchScore *= 1.2
      }
      // 如果匹配3个或以上关键词，再增加权重
      if (keywordMatchCount >= 3) {
        keywordMatchScore *= 1.1
      }

      score += Math.min(keywordMatchScore, 0.8) // 关键词最多贡献 0.8 分（提高上限）
    }

    // 3. 检查描述匹配
    if (metadata.description) {
      const desc = metadata.description.toLowerCase()
      const words = input.split(/\s+/)

      let descMatchCount = 0
      for (const word of words) {
        if (word.length > 1 && desc.includes(word)) {
          descMatchCount++
        }
      }

      if (descMatchCount > 0) {
        score += weights.description * Math.min(descMatchCount / words.length, 1)
      }
    }

    return { score: Math.min(score, 1.0), exactKeywordCount }
  }

  /**
   * 模糊匹配（检查是否包含相似的子串）
   */
  private fuzzyMatch(text: string, keyword: string): boolean {
    // 简单的模糊匹配：检查是否有连续的字符匹配
    if (keyword.length < 2) return false

    // 分割关键词为字符，检查是否大部分字符都出现在文本中
    const chars = keyword.split('')
    let matchCount = 0

    for (const char of chars) {
      if (text.includes(char)) {
        matchCount++
      }
    }

    return matchCount / chars.length >= 0.6
  }

  /**
   * 生成匹配原因说明
   */
  private generateMatchReason(userInput: string, script: Script, score: number): string {
    const reasons: string[] = []
    const input = userInput.toLowerCase()
    const { metadata } = script

    // 检查名称匹配
    if (input.includes(metadata.name.toLowerCase()) ||
        input.includes(metadata.display_name.toLowerCase())) {
      reasons.push(`脚本名称匹配`)
    }

    // 检查关键词匹配
    if (metadata.keywords) {
      const matchedKeywords = metadata.keywords.filter(kw =>
        input.includes(kw.toLowerCase())
      )
      if (matchedKeywords.length > 0) {
        reasons.push(`关键词匹配: ${matchedKeywords.join(', ')}`)
      }
    }

    // 检查描述匹配
    if (metadata.description && metadata.description.toLowerCase().includes(input)) {
      reasons.push(`描述相关`)
    }

    return reasons.length > 0
      ? reasons.join('; ')
      : `相似度 ${(score * 100).toFixed(0)}%`
  }

  /**
   * 获取最佳匹配的脚本
   */
  getBestMatch(userInput: string, availableScripts: Script[]): ScriptMatch | null {
    const matches = this.matchScripts(userInput, availableScripts)

    // 调试日志 - 显示更详细的匹配信息
    log.info({
      userInput,
      scriptCount: availableScripts.length,
      matches: matches.slice(0, 3).map(m => {
        const input = userInput.toLowerCase()
        const matchedKeywords = m.script.metadata.keywords.filter(kw =>
          input.includes(kw.toLowerCase())
        )
        return {
          name: m.script.metadata.name,
          score: m.score,
          matchedKeywords: matchedKeywords,
          exactMatchCount: (m as any).exactKeywordCount || 0
        }
      })
    }, 'Script matching results')

    return matches.length > 0 ? matches[0] : null
  }
}
