import { Tabs, Descriptions, Card, Table, Button, Space, Tag, Message, Empty, Input, Modal } from '@arco-design/web-react'
import { IconDelete, IconPlus } from '@arco-design/web-react/icon'
import { useParams } from 'react-router'
import { useIpc } from '../../hooks'
import { IPC } from '../../../shared/ipcChannels'
import { LoadingState, ErrorState } from '../../components'
import { useState } from 'react'

export default function UserDetailPage() {
  const { id } = useParams<{ id: string }>()
  const { data: user, loading, error, refresh } = useIpc<any>(IPC.USER_DETAIL, id)
  const { data: memories } = useIpc<any[]>(IPC.MEMORY_LIST_BY_USER, id)
  const [wsName, setWsName] = useState('')
  const [wsModalVisible, setWsModalVisible] = useState(false)

  if (loading) return <LoadingState />
  if (error) return <ErrorState message={error.message} onRetry={refresh} />
  if (!user) return <ErrorState message="用户不存在" />

  const handleDeleteMemory = async (memoryId: string) => {
    await window.electronAPI.invoke(IPC.MEMORY_DELETE, memoryId)
    Message.success('记忆已删除')
    refresh()
  }

  const handleCreateWorkspace = async () => {
    if (!wsName.trim()) return
    await window.electronAPI.invoke(IPC.WORKSPACE_CREATE, { userId: id, name: wsName.trim() })
    Message.success('工作区已创建')
    setWsName('')
    setWsModalVisible(false)
    refresh()
  }

  const handleDeleteWorkspace = async (wsId: string) => {
    const result = await window.electronAPI.invoke(IPC.WORKSPACE_DELETE, wsId) as { success: boolean; error?: string }
    if (result.success) {
      Message.success('工作区已删除')
      refresh()
    } else {
      Message.error(result.error || '删除失败')
    }
  }

  return (
    <div>
      <h2 style={{ marginBottom: 16 }}>{user.name}</h2>

      <Tabs defaultActiveTab="info">
        <Tabs.TabPane key="info" title="基本信息">
          <Card>
            <Descriptions column={2} data={[
              { label: 'ID', value: user.id },
              { label: '用户名', value: user.name },
              { label: 'Token', value: <code>{user.token}</code> },
              { label: '创建时间', value: new Date(user.created_at).toLocaleString() },
              { label: '记忆数量', value: user.memoryCount },
              { label: '工作区数量', value: user.workspaces?.length ?? 0 },
            ]} />
          </Card>
        </Tabs.TabPane>

        <Tabs.TabPane key="channels" title="渠道绑定">
          {(!user.channels || user.channels.length === 0) ? (
            <Empty description="暂未绑定渠道" />
          ) : (
            <Table columns={[
              { title: '渠道', dataIndex: 'channel_name' },
              { title: '渠道用户 ID', dataIndex: 'channel_user_id' },
              { title: '操作', render: (_: any, r: any) => (
                <Button size="small" type="text" status="danger"
                  onClick={async () => {
                    await window.electronAPI.invoke(IPC.USER_UNBIND_CHANNEL, r.id)
                    Message.success('已解绑')
                    refresh()
                  }}>
                  解绑
                </Button>
              )}
            ]} data={user.channels} rowKey="id" pagination={false} />
          )}
        </Tabs.TabPane>

        <Tabs.TabPane key="workspaces" title="工作空间">
          <div style={{ marginBottom: 12 }}>
            <Button type="primary" icon={<IconPlus />} onClick={() => setWsModalVisible(true)}>
              创建工作区
            </Button>
          </div>

          {(!user.workspaces || user.workspaces.length === 0) ? (
            <Empty description="暂无工作区" />
          ) : (
            <Table columns={[
              {
                title: '名称', dataIndex: 'name',
                render: (name: string, ws: any) => (
                  <Space>
                    <span>{name}</span>
                    {ws.is_default ? <Tag size="small" color="arcoblue">默认</Tag> : null}
                  </Space>
                )
              },
              { title: '描述', dataIndex: 'description', render: (d: string) => d || '-' },
              { title: '创建时间', dataIndex: 'created_at', render: (t: string) => new Date(t).toLocaleString() },
              {
                title: '操作', width: 80,
                render: (_: any, ws: any) => (
                  ws.is_default ? null : (
                    <Button size="small" type="text" status="danger" icon={<IconDelete />}
                      onClick={() => handleDeleteWorkspace(ws.id)} />
                  )
                )
              }
            ]} data={user.workspaces} rowKey="id" pagination={false} />
          )}

          <Modal
            title="创建工作区"
            visible={wsModalVisible}
            onOk={handleCreateWorkspace}
            onCancel={() => { setWsModalVisible(false); setWsName('') }}
            autoFocus={false}
            focusLock
          >
            <Input
              placeholder="工作区名称"
              value={wsName}
              onChange={setWsName}
              onPressEnter={handleCreateWorkspace}
            />
          </Modal>
        </Tabs.TabPane>

        <Tabs.TabPane key="memory" title="记忆">
          {(!memories || memories.length === 0) ? (
            <Empty description="暂无记忆" />
          ) : (
            <Table columns={[
              { title: '类别', dataIndex: 'category', render: (c: string) => (
                <Tag>{c}</Tag>
              )},
              { title: '内容', dataIndex: 'content', render: (c: string) => c.slice(0, 100) + '...' },
              { title: '重要度', dataIndex: 'importance' },
              { title: '操作', render: (_: any, r: any) => (
                <Button size="small" type="text" status="danger" icon={<IconDelete />}
                  onClick={() => handleDeleteMemory(r.id)} />
              )}
            ]} data={memories} rowKey="id" pagination={{ pageSize: 10 }} />
          )}
        </Tabs.TabPane>
      </Tabs>
    </div>
  )
}
