import { useState, useRef } from 'react'
import { Button } from '@arco-design/web-react'
import { IconSend, IconStop } from '@arco-design/web-react/icon'

interface Props {
  onSend: (text: string) => void
  onCancel: () => void
  isProcessing: boolean
  disabled?: boolean
}

export function ChatInput({ onSend, onCancel, isProcessing, disabled }: Props) {
  const [input, setInput] = useState('')
  const textareaRef = useRef<HTMLTextAreaElement>(null)

  const handleSend = () => {
    const text = input.trim()
    if (!text || isProcessing) return
    onSend(text)
    setInput('')
    // Reset textarea height
    if (textareaRef.current) {
      textareaRef.current.style.height = 'auto'
    }
  }

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault()
      handleSend()
    }
  }

  const handleInput = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    setInput(e.target.value)
    // Auto-resize
    const el = e.target
    el.style.height = 'auto'
    el.style.height = Math.min(el.scrollHeight, 200) + 'px'
  }

  return (
    <div style={{
      padding: '16px 24px 20px',
      borderTop: '1px solid var(--color-border)',
      background: 'var(--color-bg-1)',
    }}>
      <div style={{
        position: 'relative',
        background: 'var(--color-fill-2)',
        borderRadius: 16,
        border: '1px solid var(--color-border-2)',
        transition: 'border-color 0.2s',
        padding: '14px 60px 14px 18px',
      }}>
        <textarea
          ref={textareaRef}
          value={input}
          onChange={handleInput}
          onKeyDown={handleKeyDown}
          placeholder="给 Agent 发送消息..."
          disabled={disabled || isProcessing}
          rows={1}
          style={{
            width: '100%',
            border: 'none',
            outline: 'none',
            background: 'transparent',
            resize: 'none',
            fontSize: 15,
            lineHeight: '22px',
            color: 'var(--color-text-1)',
            fontFamily: 'inherit',
            overflow: 'hidden',
          }}
        />

        {/* Send / Cancel button inside the input box, bottom-right */}
        <div style={{
          position: 'absolute',
          right: 10,
          bottom: 10,
        }}>
          {isProcessing ? (
            <Button
              shape="circle"
              size="small"
              status="danger"
              type="primary"
              icon={<IconStop />}
              onClick={onCancel}
              style={{ width: 36, height: 36 }}
            />
          ) : (
            <Button
              shape="circle"
              size="small"
              type="primary"
              icon={<IconSend />}
              onClick={handleSend}
              disabled={disabled || !input.trim()}
              style={{ width: 36, height: 36 }}
            />
          )}
        </div>
      </div>

      <div style={{
        textAlign: 'center',
        fontSize: 11,
        color: 'var(--color-text-4)',
        marginTop: 8,
      }}>
        Enter 发送 · Shift+Enter 换行
      </div>
    </div>
  )
}
