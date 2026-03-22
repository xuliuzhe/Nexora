import { describe, it, expect } from 'vitest'
import { FeishuCardBuilder } from '../../../src/main/channel/plugins/feishu/FeishuCardBuilder'

describe('FeishuCardBuilder', () => {
  it('should build a progress card', () => {
    const card = FeishuCardBuilder.progressCard('任务处理', '处理中')
    const parsed = JSON.parse(card)
    expect(parsed.header.template).toBe('blue')
    expect(parsed.elements[0].text.content).toContain('处理中')
  })

  it('should build progress card with agents', () => {
    const card = FeishuCardBuilder.progressCard('任务处理', '处理中', [
      { name: 'coding', status: 'running' },
      { name: 'research', status: 'completed' }
    ])
    const parsed = JSON.parse(card)
    expect(parsed.elements).toHaveLength(2)
  })

  it('should build a result card', () => {
    const card = FeishuCardBuilder.resultCard('完成', '任务已完成', 3500)
    const parsed = JSON.parse(card)
    expect(parsed.header.template).toBe('green')
    expect(parsed.elements[1].elements[0].content).toContain('3.5s')
  })

  it('should build a result card without duration', () => {
    const card = FeishuCardBuilder.resultCard('完成', '结果摘要')
    const parsed = JSON.parse(card)
    expect(parsed.elements).toHaveLength(1)
  })

  it('should build an error card', () => {
    const card = FeishuCardBuilder.errorCard('错误', '连接失败')
    const parsed = JSON.parse(card)
    expect(parsed.header.template).toBe('red')
    expect(parsed.elements[0].text.content).toContain('连接失败')
  })
})
