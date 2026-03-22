export class FeishuCardBuilder {
  static progressCard(title: string, status: string, agents?: { name: string; status: string }[]): string {
    const elements: any[] = [
      {
        tag: 'div',
        text: { tag: 'lark_md', content: `**状态:** ${status}` }
      }
    ]

    if (agents && agents.length > 0) {
      elements.push({
        tag: 'div',
        text: {
          tag: 'lark_md',
          content: agents.map(a =>
            `${a.status === 'running' ? '🔄' : a.status === 'completed' ? '✅' : '❌'} **${a.name}**: ${a.status}`
          ).join('\n')
        }
      })
    }

    return JSON.stringify({
      config: { wide_screen_mode: true },
      header: {
        title: { tag: 'plain_text', content: title },
        template: status === '处理中' ? 'blue' : status === '完成' ? 'green' : 'red'
      },
      elements
    })
  }

  static resultCard(title: string, summary: string, durationMs?: number): string {
    const elements: any[] = [
      { tag: 'div', text: { tag: 'lark_md', content: summary } }
    ]

    if (durationMs) {
      elements.push({
        tag: 'note',
        elements: [
          { tag: 'plain_text', content: `⏱ 耗时 ${(durationMs / 1000).toFixed(1)}s` }
        ]
      })
    }

    return JSON.stringify({
      config: { wide_screen_mode: true },
      header: {
        title: { tag: 'plain_text', content: title },
        template: 'green'
      },
      elements
    })
  }

  static errorCard(title: string, error: string): string {
    return JSON.stringify({
      config: { wide_screen_mode: true },
      header: {
        title: { tag: 'plain_text', content: title },
        template: 'red'
      },
      elements: [
        { tag: 'div', text: { tag: 'lark_md', content: `**错误:** ${error}` } }
      ]
    })
  }
}
