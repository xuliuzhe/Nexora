import { Badge, Popover, List, Typography } from '@arco-design/web-react'
import { IconNotification } from '@arco-design/web-react/icon'
import { useNotification, type AppNotification } from '../hooks/useNotification'

export function NotificationBell() {
  const { notifications, unreadCount, markRead } = useNotification()

  return (
    <Popover
      trigger="click"
      position="br"
      content={
        <div style={{ width: 320, maxHeight: 320, overflowY: 'auto' }}>
          {notifications.length === 0 ? (
            <div style={{ padding: '32px 0', textAlign: 'center', color: 'var(--text-disabled)' }}>
              暂无通知
            </div>
          ) : (
            <List size="small" dataSource={notifications} render={(item: AppNotification) => (
              <List.Item key={item.id}>
                <Typography.Text bold>{item.title}</Typography.Text>
                <br />
                <Typography.Text style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
                  {item.message}
                </Typography.Text>
              </List.Item>
            )} />
          )}
        </div>
      }
      onVisibleChange={(visible) => { if (visible) markRead() }}
    >
      <Badge count={unreadCount} dot>
        <IconNotification style={{ fontSize: 18, cursor: 'pointer', color: 'var(--text-secondary)' }} />
      </Badge>
    </Popover>
  )
}
