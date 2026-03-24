import { useState } from 'react'
import { Card, Table, Tag, Button, Space, Input, Modal } from '@arco-design/web-react'
import { useSkillProposals, useSkillActions } from '../../hooks'
import { LoadingState, ErrorState, EmptyState } from '../../components'

const STATUS_COLORS: Record<string, string> = {
  pending: 'orange',
  approved: 'green',
  rejected: 'red',
}

const STATUS_LABELS: Record<string, string> = {
  pending: '待审核',
  approved: '已通过',
  rejected: '已拒绝',
}

export default function SkillProposalsPage() {
  const { data: proposals, loading, error, refresh } = useSkillProposals()
  const { reviewProposal } = useSkillActions()
  const [reviewNote, setReviewNote] = useState('')
  const [reviewingId, setReviewingId] = useState<string | null>(null)
  const [reviewAction, setReviewAction] = useState<'approve' | 'reject' | null>(null)

  if (loading) return <LoadingState />
  if (error) return <ErrorState message={error.message} onRetry={refresh} />

  const handleReview = (proposal: any, action: 'approve' | 'reject') => {
    setReviewingId(proposal.id)
    setReviewAction(action)
    setReviewNote('')
  }

  const confirmReview = async () => {
    if (!reviewingId || !reviewAction) return
    await reviewProposal(reviewingId, reviewAction, 'admin')
    setReviewingId(null)
    setReviewAction(null)
    setReviewNote('')
    refresh()
  }

  const columns = [
    {
      title: '提案者',
      dataIndex: 'proposed_by',
      key: 'proposed_by',
      width: 130,
      render: (v: string) => v || '-',
    },
    {
      title: '变更摘要',
      dataIndex: 'change_summary',
      key: 'change_summary',
      render: (summary: string) => summary || <span style={{ color: 'var(--color-text-4)' }}>无摘要</span>,
    },
    {
      title: '状态',
      dataIndex: 'status',
      key: 'status',
      width: 100,
      render: (status: string) => (
        <Tag color={STATUS_COLORS[status] || 'gray'} size="small">
          {STATUS_LABELS[status] || status}
        </Tag>
      ),
    },
    {
      title: '提案时间',
      dataIndex: 'created_at',
      key: 'created_at',
      width: 180,
      render: (t: string) => t ? new Date(t).toLocaleString() : '-',
    },
    {
      title: '操作',
      key: 'actions',
      width: 160,
      render: (_: any, r: any) => {
        if (r.status !== 'pending') {
          return <span style={{ fontSize: 12, color: 'var(--color-text-4)' }}>已处理</span>
        }
        return (
          <Space>
            <Button
              type="text"
              size="small"
              status="success"
              onClick={() => handleReview(r, 'approve')}
            >
              通过
            </Button>
            <Button
              type="text"
              size="small"
              status="danger"
              onClick={() => handleReview(r, 'reject')}
            >
              拒绝
            </Button>
          </Space>
        )
      },
    },
  ]

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 16 }}>
        <h2 style={{ margin: 0 }}>技能审核</h2>
      </div>

      {(!proposals || proposals.length === 0) ? (
        <EmptyState description="暂无待审核提案" />
      ) : (
        <Card>
          <Table
            columns={columns}
            data={proposals}
            rowKey="id"
            pagination={{ pageSize: 20 }}
            expandedRowRender={(record: any) => (
              <div style={{ padding: '8px 16px' }}>
                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: '1fr 1fr',
                    gap: 16,
                  }}
                >
                  <div>
                    <div style={{ fontSize: 12, color: 'var(--color-text-3)', marginBottom: 4, fontWeight: 500 }}>
                      当前内容
                    </div>
                    <pre
                      style={{
                        background: 'var(--color-fill-2)',
                        borderRadius: 4,
                        padding: 12,
                        fontSize: 12,
                        fontFamily: 'monospace',
                        overflowX: 'auto',
                        maxHeight: 300,
                        whiteSpace: 'pre-wrap',
                        wordBreak: 'break-word',
                        margin: 0,
                      }}
                    >
                      <code>{record.current_content || '（无内容）'}</code>
                    </pre>
                  </div>
                  <div>
                    <div style={{ fontSize: 12, color: 'var(--color-text-3)', marginBottom: 4, fontWeight: 500 }}>
                      提案内容
                    </div>
                    <pre
                      style={{
                        background: 'var(--color-fill-2)',
                        borderRadius: 4,
                        padding: 12,
                        fontSize: 12,
                        fontFamily: 'monospace',
                        overflowX: 'auto',
                        maxHeight: 300,
                        whiteSpace: 'pre-wrap',
                        wordBreak: 'break-word',
                        margin: 0,
                      }}
                    >
                      <code>{record.proposed_content || '（无内容）'}</code>
                    </pre>
                  </div>
                </div>
              </div>
            )}
          />
        </Card>
      )}

      <Modal
        title={reviewAction === 'approve' ? '确认通过提案' : '确认拒绝提案'}
        visible={!!reviewingId}
        onOk={confirmReview}
        onCancel={() => { setReviewingId(null); setReviewAction(null) }}
        okButtonProps={{ status: reviewAction === 'reject' ? 'danger' : 'default' }}
      >
        <div style={{ marginBottom: 8 }}>
          审核意见（可选）：
        </div>
        <Input.TextArea
          rows={3}
          placeholder="输入审核意见..."
          value={reviewNote}
          onChange={setReviewNote}
        />
      </Modal>
    </div>
  )
}
