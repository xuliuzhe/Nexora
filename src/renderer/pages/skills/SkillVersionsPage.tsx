import { useParams, useNavigate } from 'react-router'
import { Card, Table, Tag, Button, Space } from '@arco-design/web-react'
import { IconLeft } from '@arco-design/web-react/icon'
import { useSkillVersions, useSkill, useSkillActions } from '../../hooks'
import { LoadingState, ErrorState, EmptyState } from '../../components'

export default function SkillVersionsPage() {
  const { id } = useParams<{ id: string }>()
  const navigate = useNavigate()
  const { data: skill } = useSkill(id)
  const { data: versions, loading, error, refresh } = useSkillVersions(id)
  const { rollbackSkill } = useSkillActions()

  if (loading) return <LoadingState />
  if (error) return <ErrorState message={error.message} onRetry={refresh} />

  const currentVersion = skill?.version ?? null

  const handleRollback = async (version: number) => {
    await rollbackSkill(id!, version)
    alert(`✅ 已回滚到 v${version}`)
    refresh()
  }

  const columns = [
    {
      title: '版本',
      dataIndex: 'version',
      key: 'version',
      width: 90,
      render: (v: number) => (
        <Tag size="small" color={v === currentVersion ? 'green' : 'gray'}>
          v{v}
        </Tag>
      ),
    },
    {
      title: '变更说明',
      dataIndex: 'change_note',
      key: 'change_note',
      render: (note: string) => note || <span style={{ color: 'var(--color-text-4)' }}>无</span>,
    },
    {
      title: '创建者',
      dataIndex: 'created_by',
      key: 'created_by',
      width: 130,
      render: (v: string) => v || '-',
    },
    {
      title: '创建时间',
      dataIndex: 'created_at',
      key: 'created_at',
      width: 180,
      render: (t: string) => t ? new Date(t).toLocaleString() : '-',
    },
    {
      title: '操作',
      key: 'actions',
      width: 100,
      render: (_: any, r: any) => {
        if (r.version === currentVersion) {
          return <Tag color="green" size="small">当前</Tag>
        }
        return (
          <Button
            type="text"
            size="small"
            onClick={() => handleRollback(r.version)}
          >
            回滚
          </Button>
        )
      },
    },
  ]

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 16 }}>
        <Space>
          <Button
            type="text"
            icon={<IconLeft />}
            onClick={() => navigate(`/skills/${id}`)}
          >
            返回编辑
          </Button>
          <h2 style={{ margin: 0 }}>
            版本历史{skill ? `：${skill.display_name || skill.name}` : ''}
          </h2>
        </Space>
      </div>

      {(!versions || versions.length === 0) ? (
        <EmptyState description="暂无版本历史" />
      ) : (
        <Card>
          <Table
            columns={columns}
            data={versions}
            rowKey="version"
            pagination={false}
            expandedRowRender={(record: any) => (
              <div style={{ padding: '8px 16px' }}>
                <div style={{ fontSize: 12, color: 'var(--color-text-3)', marginBottom: 4 }}>
                  版本内容：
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
                  <code>{record.content || '（无内容）'}</code>
                </pre>
              </div>
            )}
          />
        </Card>
      )}
    </div>
  )
}
