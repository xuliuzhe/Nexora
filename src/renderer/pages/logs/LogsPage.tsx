import { Card, Select, Space, Typography, Radio, Tag, Descriptions } from '@arco-design/web-react'
import { Table } from '@arco-design/web-react'
import { useIpc } from '../../hooks'
import { IPC } from '../../../shared/ipcChannels'
import { LoadingState, ErrorState, EmptyState } from '../../components'
import { useState } from 'react'
import { TaskTree, type TaskTreeNode } from './TaskTree'

type ViewMode = 'tree' | 'table'

export default function LogsPage() {
  const [userId, setUserId] = useState<string | undefined>()
  const [statusFilter, setStatusFilter] = useState<string>('')
  const [viewMode, setViewMode] = useState<ViewMode>('tree')

  // Tree data (uses the new LOG_LIST_TREE channel)
  const {
    data: treeRoots,
    loading: treeLoading,
    error: treeError,
    refresh: treeRefresh,
  } = useIpc<TaskTreeNode[]>(IPC.LOG_LIST_TREE, userId)

  // Flat data for table view (existing channel)
  const {
    data: logs,
    loading: tableLoading,
    error: tableError,
    refresh: tableRefresh,
  } = useIpc<any[]>(IPC.LOG_LIST, userId)

  const { data: costSummary } = useIpc<any>(IPC.LOG_COST_SUMMARY)
  const { data: users } = useIpc<any[]>(IPC.USER_LIST)

  const loading = viewMode === 'tree' ? treeLoading : tableLoading
  const error = viewMode === 'tree' ? treeError : tableError
  const refresh = viewMode === 'tree' ? treeRefresh : tableRefresh

  if (loading) return <LoadingState />
  if (error) return <ErrorState message={error.message} onRetry={refresh} />

  // ── table columns ────────────────────────────────────────────────────────
  const columns = [
    {
      title: 'Agent', dataIndex: 'agent_name', key: 'agent_name',
      render: (name: string) => <Tag color="arcoblue" size="small">{name}</Tag>,
    },
    { title: '层级', dataIndex: 'agent_layer', key: 'agent_layer',
      render: (layer: string | null) => {
        if (!layer) return '-'
        const colors: Record<string, string> = { director: 'purple', manager: 'arcoblue', worker: 'green' }
        const labels: Record<string, string> = { director: '调度层', manager: '管理层', worker: '执行层' }
        return <Tag color={colors[layer] ?? 'gray'} size="small">{labels[layer] ?? layer}</Tag>
      },
    },
    { title: '类型', dataIndex: 'task_type', key: 'task_type' },
    {
      title: '状态', dataIndex: 'status', key: 'status',
      render: (s: string) => {
        const colors: Record<string, string> = {
          completed: 'green', failed: 'red', running: 'blue',
          pending: 'gray', cancelled: 'orange',
        }
        const labels: Record<string, string> = {
          completed: '已完成', failed: '失败', running: '运行中',
          pending: '等待中', cancelled: '已取消',
        }
        return <Tag color={colors[s] || 'gray'} size="small">{labels[s] ?? s}</Tag>
      },
    },
    {
      title: '耗时', dataIndex: 'duration_ms', key: 'duration',
      render: (ms: number) => {
        if (!ms) return '-'
        return ms < 1000 ? `${ms}ms` : `${(ms / 1000).toFixed(1)}s`
      },
    },
    {
      title: 'Tokens', key: 'tokens',
      render: (_: any, r: any) => (
        <span style={{ fontSize: 12 }}>
          {r.prompt_tokens + r.completion_tokens}
          <span style={{ color: 'var(--color-text-4)', marginLeft: 4 }}>
            ({r.prompt_tokens}↑ {r.completion_tokens}↓)
          </span>
        </span>
      ),
    },
    {
      title: '时间', dataIndex: 'created_at', key: 'time',
      render: (t: string) => new Date(t).toLocaleString(),
    },
  ]

  const filtered = (logs || []).filter((l: any) =>
    !statusFilter || l.status === statusFilter
  )

  // ── filtered tree (by status) ────────────────────────────────────────────
  function filterTree(nodes: TaskTreeNode[]): TaskTreeNode[] {
    if (!statusFilter) return nodes
    return nodes
      .map(n => ({ ...n, children: filterTree(n.children) }))
      .filter(n => n.status === statusFilter || n.children.length > 0)
  }

  const filteredTree = filterTree(treeRoots ?? [])

  return (
    <div>
      <h2 style={{ marginBottom: 16 }}>任务日志</h2>

      {/* Cost summary card */}
      {costSummary && (
        <Card style={{ marginBottom: 16 }}>
          <Space size="large">
            <Typography.Text>
              今日 Token: <strong>{costSummary.totalPromptTokens + costSummary.totalCompletionTokens}</strong>
            </Typography.Text>
            <Typography.Text style={{ color: 'var(--color-text-3)' }}>
              Prompt: {costSummary.totalPromptTokens} | Completion: {costSummary.totalCompletionTokens}
            </Typography.Text>
          </Space>
        </Card>
      )}

      {/* Toolbar */}
      <Space style={{ marginBottom: 16 }}>
        <Select
          placeholder="筛选用户"
          allowClear
          style={{ width: 160 }}
          onChange={(v) => setUserId(v || undefined)}
        >
          {(users || []).map((u: any) => (
            <Select.Option key={u.id} value={u.id}>{u.name}</Select.Option>
          ))}
        </Select>

        <Select
          placeholder="筛选状态"
          allowClear
          style={{ width: 120 }}
          onChange={(v) => setStatusFilter(v || '')}
        >
          {['pending', 'running', 'completed', 'failed', 'cancelled'].map(s => (
            <Select.Option key={s} value={s}>{s}</Select.Option>
          ))}
        </Select>

        <Radio.Group
          type="button"
          value={viewMode}
          onChange={(v) => setViewMode(v as ViewMode)}
        >
          <Radio value="tree">树形视图</Radio>
          <Radio value="table">表格视图</Radio>
        </Radio.Group>
      </Space>

      {/* Content */}
      {viewMode === 'tree' ? (
        <Card bodyStyle={{ padding: '8px 0' }}>
          <TaskTree roots={filteredTree} />
        </Card>
      ) : (
        filtered.length === 0
          ? <EmptyState description="暂无日志" />
          : (
            <Table
              columns={columns}
              data={filtered}
              rowKey="id"
              pagination={{ pageSize: 20 }}
              expandedRowRender={(record: any) => (
                <Descriptions
                  column={1}
                  data={[
                    { label: '输入摘要', value: record.input_summary || '-' },
                    { label: '输出摘要', value: record.output_summary || '-' },
                    { label: '模型', value: record.llm_model || '-' },
                    { label: '对话 ID', value: record.conversation_id },
                    { label: '父任务 ID', value: record.parent_task_id || '-' },
                    { label: 'Plan 步骤 ID', value: record.plan_step_id || '-' },
                  ]}
                />
              )}
            />
          )
      )}
    </div>
  )
}
