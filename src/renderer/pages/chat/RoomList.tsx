import { Button, Typography, Empty } from '@arco-design/web-react'
import { IconPlus, IconDelete } from '@arco-design/web-react/icon'
import type { ChatRoom } from '../../../main/chat/types'

interface Props {
  rooms: ChatRoom[]
  selectedRoomId: string | undefined
  onSelect: (roomId: string) => void
  onCreate: () => void
  onDelete: (roomId: string) => void
}

export function RoomList({ rooms, selectedRoomId, onSelect, onCreate, onDelete }: Props) {
  return (
    <div style={{
      width: 240, borderRight: '1px solid var(--color-border)',
      display: 'flex', flexDirection: 'column', height: '100%'
    }}>
      <div style={{ padding: '12px 16px', borderBottom: '1px solid var(--color-border)' }}>
        <Button type="primary" long icon={<IconPlus />} onClick={onCreate}>
          新对话
        </Button>
      </div>

      <div style={{ flex: 1, overflow: 'auto' }}>
        {rooms.length === 0 ? (
          <Empty description="暂无对话" style={{ marginTop: 32 }} />
        ) : (
          rooms.map(room => (
            <div
              key={room.id}
              onClick={() => onSelect(room.id)}
              style={{
                padding: '10px 16px',
                cursor: 'pointer',
                background: room.id === selectedRoomId ? 'var(--color-primary-light-1)' : 'transparent',
                borderBottom: '1px solid var(--color-border-1)',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
              }}
            >
              <div style={{ flex: 1, overflow: 'hidden' }}>
                <Typography.Text ellipsis style={{ fontSize: 14, fontWeight: 500 }}>
                  {room.title}
                </Typography.Text>
                <div style={{ fontSize: 12, color: 'var(--color-text-3)', marginTop: 2 }}>
                  {new Date(room.updatedAt * 1000).toLocaleString()}
                </div>
              </div>
              <IconDelete
                style={{ fontSize: 14, color: 'var(--color-text-3)', cursor: 'pointer', flexShrink: 0 }}
                onClick={(e: React.MouseEvent) => { e.stopPropagation(); onDelete(room.id) }}
              />
            </div>
          ))
        )}
      </div>
    </div>
  )
}
