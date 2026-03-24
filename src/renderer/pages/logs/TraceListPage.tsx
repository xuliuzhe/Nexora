import { useState } from 'react'
import { useNavigate } from 'react-router'
import { Card, Table, Tag, Space, Button, Select, Typography, Message } from '@arco-design/web-react'
import { IconDownload, IconRefresh } from '@arco-design/web-react/icon'
import { useTraceList, useCostAnalysis, useTraceActions } from '../../hooks'
import { LoadingState, ErrorState, EmptyState } from '../../components'

const STATUS_COLORS: Record<string, string> = {
  completed: 'green',
  failed: 'red',
  running: 'blue',
  pending: 'gray',
  cancelled: 'orange',
}

const STATUS_LABELS: Record<string, string> = {
  completed: '已完成',
  failed: '失败',
  running: '运行中',
  pending: '等待中',
  cancelled: '已取消',
}

export default function TraceListPage() {
  const navigate = useNavigate()
  const [statusFilter, setStatusFilter] = useState<string>('')
  const { data: traces, loading, error, refresh } = useTraceList()
  const { data: costAnalysis } = useCostAnalysis()
  const { exportTraces } = useTraceActions()

  if (loading) return <LoadingState />
  if (error) return <ErrorState message={error.message} onRetry={refresh} />

  const filtered = (traces || []).filter((t: any) =>
    !statusFilter || t.status === statusFilter
  )

  const handleExport = async () => {
    try {
      const result = await exportTraces(statusFilter ? { status: statusFilter } : undefined)
      Message.success(`已导出 ${result}`)
    } catch (e: any) {
      Message.error(`导出失败: ${e?.message || '未知错误'}`)
    }
  }

  const columns = [
    {
      title: '状态',
      dataIndex: 'status',
      key: 'status',
      width: 90,
      render: (s: string) => (
        <Tag color={STATUS_COLORS[s] || 'gray'} size="small">
          {STATUS_LABELS[s] ?? s}
        </Tag>
      ),
    },
    {
      title: 'Agent',
      dataIndex: 'agent_name',
      key: 'agent_name',
      width: 140,
      render: (name: string) => (
        <Tag color="arcoblue" size="small">{name || '-'}</Tag>
      ),
    },
    {
      title: '输入',
      dataIndex: 'input_text',
      key: 'input_text',
      render: (text: string) => (
        <span style={{ fontSize: 13, color: 'var(--color-text-2)' }}>
          {text ? (text.length > 60 ? text.slice(0, 60) + '…' : text) : '-'}
        </span>
      ),
    },
    {
      title: '耗时',
      dataIndex: 'duration_ms',
      key: 'duration',
      width: 90,
      render: (ms: number) => {
        if (!ms && ms !== 0) return '-'
        return ms < 1000 ? `${ms}ms` : `${(ms / 1000).toFixed(1)}s`
      },
    },
    {
      title: 'Tokens',
      key: 'tokens',
      width: 160,
      render: (_: any, r: any) => {
        const prompt = r.prompt_tokens || 0
        const completion = r.completion_tokens || 0
        return (
          <span style={{ fontSize: 12 }}>
            {prompt + completion}
            <span style={{ color: 'var(--color-text-4)', marginLeft: 4 }}>
              ({prompt}↑ {completion}↓)
            </span>
          </span>
        )
      },
    },
    {
      title: '时间',
      dataIndex: 'created_at',
      key: 'created_at',
      width: 160,
      render: (t: string) => t ? new Date(t).toLocaleString() : '-',
    },
  ]

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 16 }}>
        <h2 style={{ margin: 0 }}>追踪日志</h2>
        <Space>
          <Button icon={<IconRefresh />} onClick={() => refresh()}>刷新</Button>
          <Button icon={<IconDownload />} onClick={handleExport}>导出 JSON</Button>
        </Space>
      </div>

      {/* 费用概览卡片 */}
      {costAnalysis && (
        <Card style={{ marginBottom: 16 }}>
          <Space size="large">
            <Typography.Text>
              今日总 Token：<strong>{(costAnalysis.totalPromptTokens || 0) + (costAnalysis.totalCompletionTokens || 0)}</strong>
            </Typography.Text>
            <Typography.Text style={{ color: 'var(--color-text-3)' }}>
              Prompt: {costAnalysis.totalPromptTokens || 0} | Completion: {costAnalysis.totalCompletionTokens || 0}
            </Typography.Text>
            {costAnalysis.totalCost != null && (
              <Typography.Text style={{ color: 'var(--color-text-3)' }}>
                预估费用: ${Number(costAnalysis.totalCost).toFixed(4)}
              </Typography.Text>
            )}
          </Space>
        </Card>
      )}

      {/* 工具栏 */}
      <Space style={{ marginBottom: 16 }}>
        <Select
          placeholder="筛选状态"
          allowClear
          style={{ width: 140 }}
          onChange={(v) => setStatusFilter(v || '')}
        >
          {['pending', 'running', 'completed', 'failed', 'cancelled'].map(s => (
            <Select.Option key={s} value={s}>{STATUS_LABELS[s] || s}</Select.Option>
          ))}
        </Select>
      </Space>

      {filtered.length === 0 ? (
        <EmptyState description="暂无追踪记录" />
      ) : (
        <Table
          columns={columns}
          data={filtered}
          rowKey="id"
          pagination={{ pageSize: 20 }}
          onRow={(record: any) => ({
            onClick: () => navigate(`/logs/trace/${record.id}`),
            style: { cursor: 'pointer' },
          })}
        />
      )}
    </div>
  )
}
