import { Tag, Typography, Collapse } from '@arco-design/web-react'
import { IconCheck, IconClose, IconTool, IconLoading, IconRobot } from '@arco-design/web-react/icon'
import type { ChatMessage, TextContent, ToolCallContent, ToolResultContent, StatusContent } from '../../../main/chat/types'
import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import rehypeHighlight from 'rehype-highlight'
import 'highlight.js/styles/github.css'
import './markdown.css'

export function MessageBubble({ message }: { message: ChatMessage }) {
  const { role, contentType, agentName } = message

  if (contentType === 'status') {
    const c = message.content as StatusContent
    return (
      <div style={{ textAlign: 'center', padding: '8px 0', fontSize: 13, color: 'var(--color-text-3)' }}>
        {c.status === 'thinking' && <><IconLoading spin style={{ marginRight: 6 }} />思考中...</>}
        {c.status === 'executing' && <><IconLoading spin style={{ marginRight: 6 }} />执行中...</>}
        {c.status === 'completed' && <><IconCheck style={{ marginRight: 6, color: 'var(--color-success)' }} />完成</>}
        {c.status === 'failed' && <><IconClose style={{ marginRight: 6, color: 'var(--color-danger)' }} />失败: {c.detail}</>}
      </div>
    )
  }

  if (contentType === 'tool_call') {
    const c = message.content as ToolCallContent
    return (
      <div style={{ margin: '6px 0', padding: '0 20px' }}>
        <Collapse bordered={false} style={{ background: 'var(--color-fill-1)', borderRadius: 10 }}>
          <Collapse.Item
            name="tool"
            header={
              <span style={{ fontSize: 13, display: 'flex', alignItems: 'center', gap: 6 }}>
                <IconTool style={{ fontSize: 14 }} />
                {agentName && <Tag size="small" color="arcoblue">{agentName}</Tag>}
                <span>调用</span>
                <code style={{ fontFamily: 'monospace', fontSize: 13, fontWeight: 600 }}>{c.toolName}</code>
              </span>
            }
          >
            <pre style={{ fontSize: 13, margin: 0, whiteSpace: 'pre-wrap', wordBreak: 'break-all', lineHeight: 1.5 }}>
              {JSON.stringify(c.args, null, 2)}
            </pre>
          </Collapse.Item>
        </Collapse>
      </div>
    )
  }

  if (contentType === 'tool_result') {
    const c = message.content as ToolResultContent
    return (
      <div style={{ margin: '6px 0', padding: '0 20px' }}>
        <Collapse bordered={false} style={{
          background: c.success ? 'var(--color-success-light-1)' : 'var(--color-danger-light-1)',
          borderRadius: 10
        }}>
          <Collapse.Item
            name="result"
            header={
              <span style={{ fontSize: 13, display: 'flex', alignItems: 'center', gap: 6 }}>
                {c.success
                  ? <IconCheck style={{ color: 'var(--color-success)', fontSize: 14 }} />
                  : <IconClose style={{ color: 'var(--color-danger)', fontSize: 14 }} />
                }
                <code style={{ fontFamily: 'monospace', fontSize: 13, fontWeight: 600 }}>{c.toolName}</code>
                <span>{c.success ? '成功' : '失败'}</span>
              </span>
            }
          >
            <pre style={{ fontSize: 13, margin: 0, whiteSpace: 'pre-wrap', wordBreak: 'break-all', maxHeight: 240, overflow: 'auto', lineHeight: 1.5 }}>
              {c.result}
            </pre>
          </Collapse.Item>
        </Collapse>
      </div>
    )
  }

  // Text message
  const c = message.content as TextContent
  const isUser = role === 'user'

  if (isUser) {
    return (
      <div style={{ display: 'flex', justifyContent: 'flex-end', padding: '8px 20px' }}>
        <div style={{
          maxWidth: '75%',
          padding: '12px 16px',
          borderRadius: '18px 18px 4px 18px',
          background: 'var(--color-primary-light-1)',
          color: 'var(--color-primary-6)',
          fontSize: 15,
          lineHeight: 1.6,
        }}>
          <div style={{ whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}>
            {c.text}
          </div>
        </div>
      </div>
    )
  }

  // Agent message
  return (
    <div style={{ padding: '8px 20px' }}>
      <div style={{ display: 'flex', alignItems: 'flex-start', gap: 10 }}>
        {/* Agent avatar */}
        <div style={{
          width: 32, height: 32, borderRadius: 8,
          background: 'var(--color-primary-light-1)',
          display: 'flex', alignItems: 'center', justifyContent: 'center',
          flexShrink: 0,
        }}>
          <IconRobot style={{ fontSize: 18, color: 'var(--color-primary-6)' }} />
        </div>
        <div style={{ flex: 1, minWidth: 0 }}>
          {agentName && (
            <div style={{ marginBottom: 4, fontSize: 12, color: 'var(--color-text-3)', fontWeight: 500 }}>
              {agentName}
            </div>
          )}
          <div style={{
            padding: '12px 16px',
            borderRadius: '4px 18px 18px 18px',
            background: 'var(--color-fill-2)',
            fontSize: 15,
            lineHeight: 1.6,
            maxWidth: '85%',
          }}>
            <div className="markdown-content">
              <ReactMarkdown
                remarkPlugins={[remarkGfm]}
                rehypePlugins={[rehypeHighlight]}
              >
                {c.text}
              </ReactMarkdown>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
