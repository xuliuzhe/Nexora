import { useState } from 'react'
import { Tag, Tooltip, Typography } from '@arco-design/web-react'
import {
  IconDown,
  IconRight,
  IconCheckCircle,
  IconCloseCircle,
  IconLoading,
  IconClockCircle,
} from '@arco-design/web-react/icon'

export interface TaskTreeNode {
  id: string
  agent_name: string
  agent_layer: 'director' | 'manager' | 'worker' | null
  task_type: string
  description: string
  input_summary: string | null
  output_summary: string | null
  status: 'pending' | 'running' | 'completed' | 'failed' | 'cancelled'
  duration_ms: number | null
  prompt_tokens: number
  completion_tokens: number
  llm_model: string | null
  parent_task_id: string | null
  plan_step_id: string | null
  created_at: string
  children: TaskTreeNode[]
}

// ── helpers ──────────────────────────────────────────────────────────────────

const STATUS_COLOR: Record<string, string> = {
  completed: 'green',
  failed: 'red',
  running: 'blue',
  pending: 'gray',
  cancelled: 'orange',
}

const STATUS_LABEL: Record<string, string> = {
  completed: '已完成',
  failed: '失败',
  running: '运行中',
  pending: '等待中',
  cancelled: '已取消',
}

const LAYER_COLOR: Record<string, string> = {
  director: 'purple',
  manager: 'arcoblue',
  worker: 'green',
}

const LAYER_LABEL: Record<string, string> = {
  director: '调度层',
  manager: '管理层',
  worker: '执行层',
}

function StatusIcon({ status }: { status: string }) {
  if (status === 'completed') return <IconCheckCircle style={{ color: 'var(--color-success-6)', marginRight: 6 }} />
  if (status === 'failed') return <IconCloseCircle style={{ color: 'var(--color-danger-6)', marginRight: 6 }} />
  if (status === 'running') return <IconLoading style={{ color: 'var(--color-primary-6)', marginRight: 6 }} />
  return <IconClockCircle style={{ color: 'var(--color-text-4)', marginRight: 6 }} />
}

function formatDuration(ms: number | null): string {
  if (ms == null) return '-'
  if (ms < 1000) return `${ms}ms`
  return `${(ms / 1000).toFixed(1)}s`
}

// ── single tree node row ──────────────────────────────────────────────────────

interface NodeRowProps {
  node: TaskTreeNode
  depth: number
}

function NodeRow({ node, depth }: NodeRowProps) {
  const [expanded, setExpanded] = useState(true)
  const hasChildren = node.children.length > 0

  return (
    <div>
      {/* Row */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          padding: '6px 8px',
          paddingLeft: depth * 20 + 8,
          borderRadius: 4,
          cursor: hasChildren ? 'pointer' : 'default',
          transition: 'background 0.15s',
          userSelect: 'none',
        }}
        className="task-tree-row"
        onClick={() => hasChildren && setExpanded(v => !v)}
      >
        {/* Expand toggle */}
        <span style={{ width: 16, display: 'inline-flex', alignItems: 'center', flexShrink: 0 }}>
          {hasChildren ? (
            expanded
              ? <IconDown style={{ fontSize: 12, color: 'var(--color-text-3)' }} />
              : <IconRight style={{ fontSize: 12, color: 'var(--color-text-3)' }} />
          ) : null}
        </span>

        {/* Status icon */}
        <StatusIcon status={node.status} />

        {/* Agent name */}
        <span style={{ fontWeight: 500, marginRight: 8, minWidth: 120, flexShrink: 0 }}>
          {node.agent_name}
        </span>

        {/* Layer badge */}
        {node.agent_layer && (
          <Tag color={LAYER_COLOR[node.agent_layer] ?? 'gray'} size="small" style={{ marginRight: 8 }}>
            {LAYER_LABEL[node.agent_layer] ?? node.agent_layer}
          </Tag>
        )}

        {/* Task type */}
        <Typography.Text type="secondary" style={{ fontSize: 12, marginRight: 8, flexShrink: 0 }}>
          {node.task_type}
        </Typography.Text>

        {/* Input summary (truncated) */}
        {node.input_summary && (
          <Tooltip content={node.input_summary}>
            <Typography.Text
              style={{ fontSize: 12, flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}
            >
              {node.input_summary}
            </Typography.Text>
          </Tooltip>
        )}

        {/* Spacer */}
        <span style={{ flex: 1 }} />

        {/* Status tag */}
        <Tag color={STATUS_COLOR[node.status] ?? 'gray'} size="small" style={{ marginRight: 12, flexShrink: 0 }}>
          {STATUS_LABEL[node.status] ?? node.status}
        </Tag>

        {/* Duration */}
        <span style={{ fontSize: 12, color: 'var(--color-text-3)', width: 56, textAlign: 'right', flexShrink: 0 }}>
          {formatDuration(node.duration_ms)}
        </span>

        {/* Token usage */}
        <Tooltip
          content={`Prompt: ${node.prompt_tokens} | Completion: ${node.completion_tokens}`}
        >
          <span style={{ fontSize: 12, color: 'var(--color-text-3)', width: 72, textAlign: 'right', flexShrink: 0, marginLeft: 8 }}>
            {node.prompt_tokens + node.completion_tokens > 0
              ? `${node.prompt_tokens + node.completion_tokens} tok`
              : '-'}
          </span>
        </Tooltip>
      </div>

      {/* Children */}
      {hasChildren && expanded && (
        <div
          style={{
            borderLeft: '1px dashed var(--color-border-2)',
            marginLeft: depth * 20 + 18,
          }}
        >
          {node.children.map(child => (
            <NodeRow key={child.id} node={child} depth={depth + 1} />
          ))}
        </div>
      )}
    </div>
  )
}

// ── public component ─────────────────────────────────────────────────────────

interface TaskTreeProps {
  roots: TaskTreeNode[]
}

export function TaskTree({ roots }: TaskTreeProps) {
  if (roots.length === 0) {
    return (
      <div style={{ padding: '32px 0', textAlign: 'center', color: 'var(--color-text-4)' }}>
        暂无任务日志
      </div>
    )
  }

  return (
    <div style={{ fontFamily: 'var(--font-family-code, monospace)' }}>
      {/* Header */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          padding: '4px 8px',
          paddingLeft: 44,
          fontSize: 12,
          color: 'var(--color-text-4)',
          borderBottom: '1px solid var(--color-border-1)',
          marginBottom: 4,
        }}
      >
        <span style={{ minWidth: 120, marginRight: 8 }}>Agent</span>
        <span style={{ marginRight: 8, width: 56 }}>层级</span>
        <span style={{ marginRight: 8, width: 80 }}>类型</span>
        <span style={{ flex: 1 }}>输入摘要</span>
        <span style={{ width: 64, marginRight: 12, textAlign: 'right' }}>状态</span>
        <span style={{ width: 56, textAlign: 'right' }}>耗时</span>
        <span style={{ width: 72, textAlign: 'right', marginLeft: 8 }}>Token</span>
      </div>

      {/* Rows */}
      {roots.map(node => (
        <NodeRow key={node.id} node={node} depth={0} />
      ))}
    </div>
  )
}
