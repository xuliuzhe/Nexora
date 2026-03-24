import { useState, useEffect } from 'react'
import { Select, Space } from '@arco-design/web-react'
import { useIpc } from '../../hooks/useIpc'
import { useChatRooms } from '../../hooks/useChatRooms'
import { useChat } from '../../hooks/useChat'
import { IPC } from '../../../shared/ipcChannels'
import { RoomList } from './RoomList'
import { MessageList } from './MessageList'
import { ChatInput } from './ChatInput'
import { AgentActivityBar } from '../../components/AgentActivityBar'
import { MiniTopology } from '../../components/MiniTopology'

export default function ChatRoomPage() {
  const [selectedUserId, setSelectedUserId] = useState<string>()
  const [selectedWorkspaceId, setSelectedWorkspaceId] = useState<string>()
  const [selectedRoomId, setSelectedRoomId] = useState<string>()

  const { data: users } = useIpc<any[]>(IPC.USER_LIST)
  const { data: workspaces } = useIpc<any[]>(
    selectedUserId ? IPC.WORKSPACE_LIST : (null as any),
    selectedUserId
  )

  // Auto-select first user and their default workspace
  useEffect(() => {
    if (users && users.length > 0 && !selectedUserId) {
      setSelectedUserId(users[0].id)
    }
  }, [users, selectedUserId])

  useEffect(() => {
    if (workspaces && workspaces.length > 0 && !selectedWorkspaceId) {
      const defaultWs = workspaces.find((ws: any) => ws.is_default) ?? workspaces[0]
      setSelectedWorkspaceId(defaultWs.id)
    }
  }, [workspaces, selectedWorkspaceId])

  const { rooms, createRoom, deleteRoom } = useChatRooms(selectedUserId, selectedWorkspaceId)

  // Auto-select the most recent room when returning to the page
  useEffect(() => {
    if (rooms.length > 0 && !selectedRoomId) {
      setSelectedRoomId(rooms[0].id)
    }
  }, [rooms, selectedRoomId])

  const { messages, loading, isProcessing, status, sendMessage, cancelExecution } = useChat(selectedRoomId)

  const handleCreateRoom = async () => {
    const room = await createRoom()
    if (room) setSelectedRoomId(room.id)
  }

  const handleDeleteRoom = async (roomId: string) => {
    await deleteRoom(roomId)
    if (selectedRoomId === roomId) setSelectedRoomId(undefined)
  }

  const handleSend = (text: string) => {
    if (selectedUserId && selectedWorkspaceId) {
      sendMessage(text, selectedUserId, selectedWorkspaceId)
    }
  }

  const hasContext = selectedUserId && selectedWorkspaceId

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: 'calc(100vh - 60px)' }}>
      {/* User/Workspace selector bar */}
      <div style={{ padding: '8px 16px', borderBottom: '1px solid var(--color-border)', display: 'flex', alignItems: 'center', gap: 12 }}>
        <span style={{ fontSize: 13, color: 'var(--color-text-3)' }}>用户:</span>
        <Select
          size="small"
          style={{ width: 160 }}
          value={selectedUserId}
          onChange={(val) => {
            setSelectedUserId(val)
            setSelectedWorkspaceId(undefined)
            setSelectedRoomId(undefined)
          }}
          placeholder="选择用户"
        >
          {(users ?? []).map((u: any) => (
            <Select.Option key={u.id} value={u.id}>{u.name}</Select.Option>
          ))}
        </Select>
        <span style={{ fontSize: 13, color: 'var(--color-text-3)' }}>工作空间:</span>
        <Select
          size="small"
          style={{ width: 160 }}
          value={selectedWorkspaceId}
          onChange={(val) => {
            setSelectedWorkspaceId(val)
            setSelectedRoomId(undefined)
          }}
          placeholder="选择工作空间"
          disabled={!selectedUserId}
        >
          {(workspaces ?? []).map((ws: any) => (
            <Select.Option key={ws.id} value={ws.id}>{ws.name}</Select.Option>
          ))}
        </Select>
      </div>

      {/* Main chat area */}
      <div style={{ flex: 1, display: 'flex', overflow: 'hidden' }}>
        {hasContext ? (
          <>
            <RoomList
              rooms={rooms}
              selectedRoomId={selectedRoomId}
              onSelect={setSelectedRoomId}
              onCreate={handleCreateRoom}
              onDelete={handleDeleteRoom}
            />
            <div style={{ flex: 1, display: 'flex', flexDirection: 'column' }}>
              {selectedRoomId ? (
                <>
                  <MessageList messages={messages} loading={loading} status={status} />
                  <AgentActivityBar roomId={selectedRoomId} />
                  <ChatInput
                    onSend={handleSend}
                    onCancel={cancelExecution}
                    isProcessing={isProcessing}
                  />
                  <MiniTopology />
                </>
              ) : (
                <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--color-text-3)' }}>
                  选择或创建一个对话开始聊天
                </div>
              )}
            </div>
          </>
        ) : (
          <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--color-text-3)' }}>
            {!users || users.length === 0
              ? '请先在"用户"页面创建一个用户'
              : '请选择用户和工作空间'}
          </div>
        )}
      </div>
    </div>
  )
}
