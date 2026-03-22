import { Table, Button, Modal, Input, Form, Space, Message, Tag } from '@arco-design/web-react'
import { IconPlus, IconDelete, IconCopy } from '@arco-design/web-react/icon'
import { useIpc } from '../../hooks'
import { IPC } from '../../../shared/ipcChannels'
import { LoadingState, EmptyState, ErrorState } from '../../components'
import { useState } from 'react'
import { useNavigate } from 'react-router'

export default function UsersPage() {
  const { data: users, loading, error, refresh } = useIpc<any[]>(IPC.USER_LIST)
  const [showAdd, setShowAdd] = useState(false)
  const [form] = Form.useForm()
  const navigate = useNavigate()

  const handleAdd = async () => {
    try {
      const values = await form.validate()
      await window.electronAPI.invoke(IPC.USER_CREATE, values.name)
      Message.success('用户创建成功')
      setShowAdd(false)
      form.resetFields()
      refresh()
    } catch {
      // validation error
    }
  }

  const handleDelete = async (id: string) => {
    Modal.confirm({
      title: '确认删除',
      content: '删除后无法恢复，确定要删除该用户吗？',
      onOk: async () => {
        await window.electronAPI.invoke(IPC.USER_DELETE, id)
        Message.success('已删除')
        refresh()
      }
    })
  }

  if (loading) return <LoadingState />
  if (error) return <ErrorState message={error.message} onRetry={refresh} />

  const columns = [
    { title: '用户名', dataIndex: 'name', key: 'name' },
    { title: 'Token', dataIndex: 'token', key: 'token',
      render: (token: string) => (
        <Space>
          <code style={{ fontSize: 12 }}>{token.slice(0, 8)}...</code>
          <IconCopy style={{ cursor: 'pointer', color: 'var(--text-secondary)' }}
            onClick={() => { navigator.clipboard.writeText(token); Message.success('已复制') }} />
        </Space>
      )
    },
    { title: '创建时间', dataIndex: 'created_at', key: 'created_at',
      render: (t: string) => new Date(t).toLocaleDateString()
    },
    { title: '操作', key: 'actions',
      render: (_: any, record: any) => (
        <Space>
          <Button size="small" type="text" onClick={() => navigate(`/users/${record.id}`)}>详情</Button>
          <Button size="small" type="text" status="danger" onClick={() => handleDelete(record.id)}>
            <IconDelete />
          </Button>
        </Space>
      )
    }
  ]

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 16 }}>
        <h2 style={{ margin: 0 }}>用户管理</h2>
        <Button type="primary" icon={<IconPlus />} onClick={() => setShowAdd(true)}>添加用户</Button>
      </div>

      {(!users || users.length === 0) ? <EmptyState description="暂无用户" /> : (
        <Table columns={columns} data={users} rowKey="id" pagination={false} />
      )}

      <Modal title="添加用户" visible={showAdd} onOk={handleAdd} onCancel={() => setShowAdd(false)}>
        <Form form={form} layout="vertical">
          <Form.Item label="用户名" field="name" rules={[{ required: true, message: '请输入用户名' }]}>
            <Input placeholder="输入用户名" />
          </Form.Item>
        </Form>
      </Modal>
    </div>
  )
}
