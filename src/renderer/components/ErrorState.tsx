import { Result, Button } from '@arco-design/web-react'

export function ErrorState({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <Result status="error" title="出错了" subTitle={message}
      extra={onRetry && <Button type="primary" onClick={onRetry}>重试</Button>}
    />
  )
}
