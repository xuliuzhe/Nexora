import { Empty } from '@arco-design/web-react'

export function EmptyState({ description = '暂无数据' }: { description?: string }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '64px 0' }}>
      <Empty description={description} />
    </div>
  )
}
