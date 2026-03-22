import { Spin } from '@arco-design/web-react'

export function LoadingState({ tip = '加载中...' }: { tip?: string }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '64px 0' }}>
      <Spin tip={tip} />
    </div>
  )
}
