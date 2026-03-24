import { useState } from 'react'
import { useNavigate } from 'react-router'
import { Card, Table, Input, Tag, Switch, Button, Space, Modal, Select } from '@arco-design/web-react'
import { IconPlus, IconRefresh, IconEdit, IconDelete } from '@arco-design/web-react/icon'
import { useSkillList, useSkillActions } from '../../hooks'
import { LoadingState, ErrorState, EmptyState } from '../../components'

const SOURCE_COLORS: Record<string, string> = {
  builtin: 'arcoblue',
  user: 'green',
  file: 'purple',
}

const SOURCE_LABELS: Record<string, string> = {
  builtin: '内置',
  user: '用户',
  file: '文件',
}

export default function SkillListPage() {
  const navigate = useNavigate()
  const { data: skills, loading, error, refresh } = useSkillList()
  const { deleteSkill, toggleSkill, reloadFiles } = useSkillActions()
  const [search, setSearch] = useState('')
  const [sourceFilter, setSourceFilter] = useState<string>('')

  if (loading) return <LoadingState />
  if (error) return <ErrorState message={error.message} onRetry={refresh} />

  const filtered = (skills || []).filter((s: any) => {
    const matchSearch = !search ||
      s.name?.toLowerCase().includes(search.toLowerCase()) ||
      s.display_name?.toLowerCase().includes(search.toLowerCase()) ||
      s.description?.toLowerCase().includes(search.toLowerCase())
    const matchSource = !sourceFilter || s.source === sourceFilter
    return matchSearch && matchSource
  })

  const handleDelete = (record: any) => {
    Modal.confirm({
      title: '删除 Skill',
      content: `确定要删除 Skill「${record.display_name || record.name}」吗？此操作不可撤销。`,
      okButtonProps: { status: 'danger' },
      onOk: async () => {
        await deleteSkill(record.id)
        refresh()
      },
    })
  }

  const handleToggle = async (record: any, checked: boolean) => {
    await toggleSkill(record.id, checked)
    refresh()
  }

  const handleReloadFiles = async () => {
    await reloadFiles()
    refresh()
  }

  const columns = [
    {
      title: '名称',
      dataIndex: 'name',
      key: 'name',
      render: (_: string, r: any) => (
        <div>
          <div style={{ fontWeight: 500 }}>{r.display_name || r.name}</div>
          <div style={{ fontSize: 12, color: 'var(--color-text-3)' }}>{r.name}</div>
        </div>
      ),
    },
    {
      title: '描述',
      dataIndex: 'description',
      key: 'description',
      render: (desc: string) => (
        <span style={{ fontSize: 13, color: 'var(--color-text-2)' }}>
          {desc || '-'}
        </span>
      ),
    },
    {
      title: '来源',
      dataIndex: 'source',
      key: 'source',
      width: 90,
      render: (source: string) => (
        <Tag color={SOURCE_COLORS[source] || 'gray'} size="small">
          {SOURCE_LABELS[source] || source}
        </Tag>
      ),
    },
    {
      title: '版本',
      dataIndex: 'version',
      key: 'version',
      width: 80,
      render: (v: number) => (
        <Tag size="small">v{v ?? 1}</Tag>
      ),
    },
    {
      title: '标签',
      dataIndex: 'tags',
      key: 'tags',
      render: (tags: string) => {
        if (!tags) return '-'
        let parsed: string[] = []
        try { parsed = JSON.parse(tags) } catch { parsed = [] }
        return (
          <Space size={4} wrap>
            {parsed.map((t: string) => (
              <Tag key={t} size="small" color="gray">{t}</Tag>
            ))}
          </Space>
        )
      },
    },
    {
      title: '启用',
      dataIndex: 'is_active',
      key: 'is_active',
      width: 80,
      render: (val: number, r: any) => (
        <Switch
          checked={val === 1 || val === true}
          onChange={(checked) => handleToggle(r, checked)}
          size="small"
        />
      ),
    },
    {
      title: '操作',
      key: 'actions',
      width: 120,
      render: (_: any, r: any) => (
        <Space>
          <Button
            type="text"
            size="small"
            icon={<IconEdit />}
            onClick={() => navigate(`/skills/${r.id}`)}
          />
          <Button
            type="text"
            size="small"
            status="danger"
            icon={<IconDelete />}
            onClick={() => handleDelete(r)}
          />
        </Space>
      ),
    },
  ]

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 16 }}>
        <h2 style={{ margin: 0 }}>技能管理</h2>
        <Space>
          <Button icon={<IconRefresh />} onClick={handleReloadFiles}>重新加载文件</Button>
          <Button type="primary" icon={<IconPlus />} onClick={() => navigate('/skills/new')}>
            创建 Skill
          </Button>
        </Space>
      </div>

      <Card style={{ marginBottom: 16 }}>
        <Space>
          <Input
            placeholder="搜索名称或描述"
            value={search}
            onChange={setSearch}
            allowClear
            style={{ width: 220 }}
          />
          <Select
            placeholder="来源筛选"
            allowClear
            style={{ width: 120 }}
            onChange={(v) => setSourceFilter(v || '')}
          >
            <Select.Option value="builtin">内置</Select.Option>
            <Select.Option value="user">用户</Select.Option>
            <Select.Option value="file">文件</Select.Option>
          </Select>
        </Space>
      </Card>

      {filtered.length === 0 ? (
        <EmptyState description="暂无 Skill" />
      ) : (
        <Table
          columns={columns}
          data={filtered}
          rowKey="id"
          pagination={{ pageSize: 20 }}
        />
      )}
    </div>
  )
}
