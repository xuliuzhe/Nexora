import { Table, Card, Tag, Select, Space, Typography, Descriptions } from '@arco-design/web-react'
import { useIpc } from '../../hooks'
import { IPC } from '../../../shared/ipcChannels'
import { LoadingState, ErrorState, EmptyState } from '../../components'
import { useState } from 'react'

export default function LogsPage() {
  const [userId, setUserId] = useState<string | undefined>()
  const { data: logs, loading, error, refresh } = useIpc<any[]>(IPC.LOG_LIST, userId)
  const { data: costSummary } = useIpc<any>(IPC.LOG_COST_SUMMARY)
  const { data: users } = useIpc<any[]>(IPC.USER_LIST)
  const [statusFilter, setStatusFilter] = useState<string>('')

  if (loading) return <LoadingState />
  if (error) return <ErrorState message={error.message} onRetry={refresh} />

  const filtered = (logs || []).filter((l: any) =>
    !statusFilter || l.status === statusFilter
  )

  const columns = [
    { title: 'Agent', dataIndex: 'agent_name', key: 'agent_name',
      render: (name: string) => <Tag color="arcoblue" size="small">{name}</Tag>
    },
    { title: '类型', dataIndex: 'task_type', key: 'task_type' },
    { title: '状态', dataIndex: 'status', key: 'status',
      render: (s: string) => {
        const colors: Record<string, string> = {
          completed: 'green', failed: 'red', running: 'blue',
          pending: 'gray', cancelled: 'orange'
        }
        return <Tag color={colors[s] || 'gray'} size="small">{s}</Tag>
      }
    },
    { title: '耗时', dataIndex: 'duration_ms', key: 'duration',
      render: (ms: number) => ms ? `${(ms / 1000).toFixed(1)}s` : '-'
    },
    { title: 'Tokens', key: 'tokens',
      render: (_: any, r: any) => (
        <span style={{ fontSize: 12 }}>
          {r.prompt_tokens + r.completion_tokens}
          <span style={{ color: 'var(--text-disabled)', marginLeft: 4 }}>
            ({r.prompt_tokens}↑ {r.completion_tokens}↓)
          </span>
        </span>
      )
    },
    { title: '时间', dataIndex: 'created_at', key: 'time',
      render: (t: string) => new Date(t).toLocaleString()
    },
  ]

  return (
    <div>
      <h2 style={{ marginBottom: 16 }}>任务日志</h2>

      {costSummary && (
        <Card style={{ marginBottom: 16 }}>
          <Space size="large">
            <Typography.Text>今日 Token: <strong>{costSummary.totalPromptTokens + costSummary.totalCompletionTokens}</strong></Typography.Text>
            <Typography.Text style={{ color: 'var(--text-secondary)' }}>
              Prompt: {costSummary.totalPromptTokens} | Completion: {costSummary.totalCompletionTokens}
            </Typography.Text>
          </Space>
        </Card>
      )}

      <Space style={{ marginBottom: 16 }}>
        <Select placeholder="筛选用户" allowClear style={{ width: 160 }}
          onChange={(v) => setUserId(v || undefined)}>
          {(users || []).map((u: any) => (
            <Select.Option key={u.id} value={u.id}>{u.name}</Select.Option>
          ))}
        </Select>
        <Select placeholder="筛选状态" allowClear style={{ width: 120 }}
          onChange={(v) => setStatusFilter(v || '')}>
          {['pending', 'running', 'completed', 'failed', 'cancelled'].map(s => (
            <Select.Option key={s} value={s}>{s}</Select.Option>
          ))}
        </Select>
      </Space>

      {filtered.length === 0 ? <EmptyState description="暂无日志" /> : (
        <Table columns={columns} data={filtered} rowKey="id"
          pagination={{ pageSize: 20 }}
          expandedRowRender={(record: any) => (
            <Descriptions column={1} data={[
              { label: '输入摘要', value: record.input_summary || '-' },
              { label: '输出摘要', value: record.output_summary || '-' },
              { label: '模型', value: record.llm_model || '-' },
              { label: '对话 ID', value: record.conversation_id },
            ]} />
          )}
        />
      )}
    </div>
  )
}
