import { useState } from 'react'
import { useParams, useNavigate } from 'react-router'
import { Card, Tag, Button, Space, Typography } from '@arco-design/web-react'
import { IconArrowLeft } from '@arco-design/web-react/icon'
import { useTraceDetail } from '../../hooks'
import { LoadingState, ErrorState, EmptyState } from '../../components'

const SPAN_TYPE_ICONS: Record<string, string> = {
  agent_run: '🤖',
  llm_call: '🧠',
  tool_call: '🔧',
  skill_load: '📖',
  reflection: '💡',
}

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

function formatDuration(ms: number | undefined | null): string {
  if (ms == null) return '-'
  return ms < 1000 ? `${ms}ms` : `${(ms / 1000).toFixed(1)}s`
}

interface SpanNode {
  id: string
  parent_span_id?: string | null
  span_type?: string
  name?: string
  status?: string
  duration_ms?: number
  prompt_tokens?: number
  completion_tokens?: number
  seq?: number
  input?: string
  output?: string
  children: SpanNode[]
}

function buildSpanTree(spans: any[]): SpanNode[] {
  const map = new Map<string, SpanNode>()
  const roots: SpanNode[] = []

  // 初始化所有节点
  for (const span of spans) {
    map.set(span.id, { ...span, children: [] })
  }

  // 构建树形结构
  for (const span of spans) {
    const node = map.get(span.id)!
    if (span.parent_span_id && map.has(span.parent_span_id)) {
      map.get(span.parent_span_id)!.children.push(node)
    } else {
      roots.push(node)
    }
  }

  // 按 seq 排序
  const sortBySeq = (nodes: SpanNode[]) => {
    nodes.sort((a, b) => (a.seq ?? 0) - (b.seq ?? 0))
    for (const n of nodes) sortBySeq(n.children)
  }
  sortBySeq(roots)
  return roots
}

interface SpanTreeItemProps {
  span: SpanNode
  depth: number
  selectedId: string | null
  onSelect: (span: SpanNode) => void
}

function SpanTreeItem({ span, depth, selectedId, onSelect }: SpanTreeItemProps) {
  const icon = SPAN_TYPE_ICONS[span.span_type || ''] || '📌'
  const isSelected = span.id === selectedId
  const prompt = span.prompt_tokens || 0
  const completion = span.completion_tokens || 0
  const hasTokens = prompt + completion > 0

  return (
    <div>
      <div
        onClick={() => onSelect(span)}
        style={{
          paddingLeft: 12 + depth * 20,
          paddingTop: 8,
          paddingBottom: 8,
          paddingRight: 12,
          cursor: 'pointer',
          borderRadius: 4,
          backgroundColor: isSelected ? 'var(--color-primary-light-1)' : undefined,
          display: 'flex',
          alignItems: 'center',
          gap: 8,
          borderLeft: isSelected ? '3px solid var(--color-primary-6)' : '3px solid transparent',
        }}
      >
        <span style={{ fontSize: 16 }}>{icon}</span>
        <span style={{ flex: 1, fontWeight: 500, fontSize: 13 }}>
          {span.name || span.span_type || span.id}
        </span>
        <Tag color={STATUS_COLORS[span.status || ''] || 'gray'} size="small">
          {STATUS_LABELS[span.status || ''] ?? span.status}
        </Tag>
        <span style={{ fontSize: 12, color: 'var(--color-text-3)', minWidth: 48, textAlign: 'right' }}>
          {formatDuration(span.duration_ms)}
        </span>
        {hasTokens && (
          <span style={{ fontSize: 11, color: 'var(--color-text-4)', minWidth: 80, textAlign: 'right' }}>
            {prompt + completion} ({prompt}↑{completion}↓)
          </span>
        )}
      </div>
      {span.children.map(child => (
        <SpanTreeItem
          key={child.id}
          span={child}
          depth={depth + 1}
          selectedId={selectedId}
          onSelect={onSelect}
        />
      ))}
    </div>
  )
}

export default function TraceDetailPage() {
  const { traceId } = useParams<{ traceId: string }>()
  const navigate = useNavigate()
  const { data: trace, loading, error, refresh } = useTraceDetail(traceId)
  const [selectedSpan, setSelectedSpan] = useState<SpanNode | null>(null)

  if (loading) return <LoadingState />
  if (error) return <ErrorState message={error.message} onRetry={refresh} />
  if (!trace) return <EmptyState description="未找到追踪记录" />

  const spans: any[] = trace.spans || []
  const spanTree = buildSpanTree(spans)

  return (
    <div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 16 }}>
        <Button
          icon={<IconArrowLeft />}
          onClick={() => navigate('/logs')}
          type="text"
        >
          返回列表
        </Button>
        <h2 style={{ margin: 0 }}>追踪详情</h2>
        {trace.agent_name && (
          <Tag color="arcoblue" size="small">{trace.agent_name}</Tag>
        )}
        {trace.status && (
          <Tag color={STATUS_COLORS[trace.status] || 'gray'} size="small">
            {STATUS_LABELS[trace.status] ?? trace.status}
          </Tag>
        )}
      </div>

      {/* 概要信息 */}
      {trace.input_text && (
        <Card style={{ marginBottom: 16 }}>
          <Space direction="vertical" style={{ width: '100%' }}>
            <Typography.Text bold>输入</Typography.Text>
            <Typography.Text style={{ color: 'var(--color-text-2)', fontSize: 13 }}>
              {trace.input_text}
            </Typography.Text>
          </Space>
        </Card>
      )}

      {/* Span 树 + 详情面板 */}
      <div style={{
        display: 'grid',
        gridTemplateColumns: selectedSpan ? '1fr 1fr' : '1fr',
        gap: 16,
        alignItems: 'start',
      }}>
        {/* 左侧: Span 树 */}
        <Card title={`Spans (${spans.length})`} bodyStyle={{ padding: '4px 0' }}>
          {spanTree.length === 0 ? (
            <EmptyState description="暂无 Span 记录" />
          ) : (
            spanTree.map(span => (
              <SpanTreeItem
                key={span.id}
                span={span}
                depth={0}
                selectedId={selectedSpan?.id || null}
                onSelect={setSelectedSpan}
              />
            ))
          )}
        </Card>

        {/* 右侧: Span 详情 */}
        {selectedSpan && (
          <Card
            title={
              <Space>
                <span>{SPAN_TYPE_ICONS[selectedSpan.span_type || ''] || '📌'}</span>
                <span>{selectedSpan.name || selectedSpan.span_type || selectedSpan.id}</span>
              </Space>
            }
            extra={
              <Button
                type="text"
                size="small"
                onClick={() => setSelectedSpan(null)}
              >
                关闭
              </Button>
            }
          >
            <Space direction="vertical" style={{ width: '100%' }} size="medium">
              <Space>
                <Tag color={STATUS_COLORS[selectedSpan.status || ''] || 'gray'} size="small">
                  {STATUS_LABELS[selectedSpan.status || ''] ?? selectedSpan.status}
                </Tag>
                <Typography.Text style={{ fontSize: 12, color: 'var(--color-text-3)' }}>
                  耗时: {formatDuration(selectedSpan.duration_ms)}
                </Typography.Text>
                {((selectedSpan.prompt_tokens || 0) + (selectedSpan.completion_tokens || 0)) > 0 && (
                  <Typography.Text style={{ fontSize: 12, color: 'var(--color-text-3)' }}>
                    Tokens: {(selectedSpan.prompt_tokens || 0) + (selectedSpan.completion_tokens || 0)}
                    ({selectedSpan.prompt_tokens || 0}↑ {selectedSpan.completion_tokens || 0}↓)
                  </Typography.Text>
                )}
              </Space>

              {selectedSpan.input != null && (
                <div>
                  <Typography.Text bold style={{ fontSize: 13, display: 'block', marginBottom: 6 }}>
                    输入
                  </Typography.Text>
                  <pre style={{
                    background: 'var(--color-fill-2)',
                    padding: 10,
                    borderRadius: 4,
                    fontSize: 12,
                    overflow: 'auto',
                    maxHeight: 300,
                    whiteSpace: 'pre-wrap',
                    wordBreak: 'break-word',
                    margin: 0,
                  }}>
                    {typeof selectedSpan.input === 'string'
                      ? selectedSpan.input
                      : JSON.stringify(selectedSpan.input, null, 2)}
                  </pre>
                </div>
              )}

              {selectedSpan.output != null && (
                <div>
                  <Typography.Text bold style={{ fontSize: 13, display: 'block', marginBottom: 6 }}>
                    输出
                  </Typography.Text>
                  <pre style={{
                    background: 'var(--color-fill-2)',
                    padding: 10,
                    borderRadius: 4,
                    fontSize: 12,
                    overflow: 'auto',
                    maxHeight: 300,
                    whiteSpace: 'pre-wrap',
                    wordBreak: 'break-word',
                    margin: 0,
                  }}>
                    {typeof selectedSpan.output === 'string'
                      ? selectedSpan.output
                      : JSON.stringify(selectedSpan.output, null, 2)}
                  </pre>
                </div>
              )}
            </Space>
          </Card>
        )}
      </div>
    </div>
  )
}
