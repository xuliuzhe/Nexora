import { Table, Card, Tag, Typography, Empty, Button, Input, Modal, Message, Space } from '@arco-design/web-react'
import { IconPlus, IconDelete } from '@arco-design/web-react/icon'
import { useIpc } from '../../hooks'
import { IPC } from '../../../shared/ipcChannels'
import { LoadingState, ErrorState } from '../../components'
import { useState } from 'react'
import './workspaces.css'

interface WorkspaceStats {
  conversations: number
  memories: number
  tasks: number
}

interface WorkspaceItem {
  id: string
  user_id: string
  name: string
  description: string
  is_default: 0 | 1
  created_at: string
  stats: WorkspaceStats
}

interface UserWithWorkspaces {
  id: string
  name: string
  created_at: string
  workspaces: WorkspaceItem[]
}

export default function WorkspacesPage() {
  const { data: overview, loading, error, refresh } = useIpc<UserWithWorkspaces[]>(IPC.WORKSPACE_ADMIN_OVERVIEW)

  if (loading) return <LoadingState />
  if (error) return <ErrorState message={error.message} onRetry={refresh} />

  const columns = [
    {
      title: '用户',
      dataIndex: 'name',
      width: 160,
    },
    {
      title: '工作区数量',
      dataIndex: 'workspaces',
      width: 120,
      render: (ws: WorkspaceItem[]) => ws?.length ?? 0
    },
    {
      title: '总对话数',
      width: 100,
      render: (_: unknown, record: UserWithWorkspaces) =>
        record.workspaces?.reduce((sum, ws) => sum + ws.stats.conversations, 0) ?? 0
    },
    {
      title: '总记忆数',
      width: 100,
      render: (_: unknown, record: UserWithWorkspaces) =>
        record.workspaces?.reduce((sum, ws) => sum + ws.stats.memories, 0) ?? 0
    },
    {
      title: '今日任务',
      width: 100,
      render: (_: unknown, record: UserWithWorkspaces) =>
        record.workspaces?.reduce((sum, ws) => sum + ws.stats.tasks, 0) ?? 0
    },
  ]

  const expandedRowRender = (record: UserWithWorkspaces) => {
    if (!record.workspaces || record.workspaces.length === 0) {
      return <Empty description="暂无工作区" />
    }

    const wsCols = [
      {
        title: '工作区名称',
        dataIndex: 'name',
        render: (name: string, ws: WorkspaceItem) => (
          <Space>
            <span>{name}</span>
            {ws.is_default ? <Tag size="small" color="arcoblue">默认</Tag> : null}
          </Space>
        )
      },
      { title: '描述', dataIndex: 'description', render: (d: string) => d || '-' },
      { title: '对话数', render: (_: unknown, ws: WorkspaceItem) => ws.stats.conversations },
      { title: '记忆数', render: (_: unknown, ws: WorkspaceItem) => ws.stats.memories },
      { title: '今日任务', render: (_: unknown, ws: WorkspaceItem) => ws.stats.tasks },
      { title: '创建时间', dataIndex: 'created_at', render: (t: string) => new Date(t).toLocaleString() },
      {
        title: '操作',
        width: 80,
        render: (_: unknown, ws: WorkspaceItem) => (
          ws.is_default ? null : (
            <Button size="small" type="text" status="danger" icon={<IconDelete />}
              onClick={() => handleDeleteWorkspace(ws.id)} />
          )
        )
      }
    ]

    return (
      <Table
        columns={wsCols}
        data={record.workspaces}
        rowKey="id"
        pagination={false}
        size="small"
        className="ws-nested-table"
      />
    )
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
      <h2 style={{ marginBottom: 16 }}>工作空间管理</h2>

      <Card>
        <Table
          columns={columns}
          data={overview || []}
          rowKey="id"
          expandedRowRender={expandedRowRender}
          pagination={{ pageSize: 20 }}
        />
      </Card>
    </div>
  )
}
