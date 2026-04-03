import { Card, Grid, Button, Typography, Tag, Space, Modal, Form, Input, Select } from '@arco-design/web-react'
import { IconPlus, IconSettings, IconRobot, IconMessage } from '@arco-design/web-react/icon'
import { useIpc } from '../../hooks'
import { IPC } from '../../../shared/ipcChannels'
import { LoadingState, EmptyState, ErrorState } from '../../components'
import { useState } from 'react'
import { useNavigate } from 'react-router'

const { Row, Col } = Grid

export default function AgentListPage() {
  const { data: agents, loading, error, refresh } = useIpc<any[]>(IPC.AGENT_LIST)
  const { data: templates } = useIpc<any[]>(IPC.AGENT_TEMPLATE_LIST)
  const [showCreate, setShowCreate] = useState(false)
  const [form] = Form.useForm()
  const navigate = useNavigate()

  const handleCreate = async () => {
    try {
      const values = await form.validate()
      await window.electronAPI.invoke(IPC.AGENT_CONFIG_CREATE, {
        name: values.name,
        description: values.description,
        systemPrompt: values.systemPrompt,
        capabilities: values.capabilities || [],
      })
      alert('✅ Agent 创建成功')
      setShowCreate(false)
      form.resetFields()
      refresh()
    } catch { /* validation */ }
  }

  if (loading) return <LoadingState />
  if (error) return <ErrorState message={error.message} onRetry={refresh} />

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 16 }}>
        <h2 style={{ margin: 0 }}>Agent 管理</h2>
        <Space>
          <Button
            type="primary"
            icon={<IconMessage />}
            onClick={() => navigate('/agents/config-chat')}
            style={{ backgroundColor: 'rgb(var(--success-6))', borderColor: 'rgb(var(--success-6))' }}
          >
            AI 配置助手
          </Button>
          <Button type="primary" icon={<IconPlus />} onClick={() => setShowCreate(true)}>
            自定义 Agent
          </Button>
        </Space>
      </div>

      {templates && templates.length > 0 && (
        <div style={{ marginBottom: 24 }}>
          <Typography.Text bold style={{ marginBottom: 8, display: 'block' }}>模板</Typography.Text>
          <Row gutter={16}>
            {templates.map((t: any) => (
              <Col span={8} key={t.id}>
                <Card hoverable style={{ marginBottom: 16, cursor: 'pointer' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <IconRobot style={{ fontSize: 20, color: 'var(--color-primary)' }} />
                    <Typography.Text bold>{t.name}</Typography.Text>
                  </div>
                  <Typography.Text style={{ fontSize: 12, color: 'var(--text-secondary)', display: 'block', marginTop: 8 }}>
                    {t.description}
                  </Typography.Text>
                </Card>
              </Col>
            ))}
          </Row>
        </div>
      )}

      <Typography.Text bold style={{ marginBottom: 8, display: 'block' }}>已配置 Agent</Typography.Text>
      {(!agents || agents.length === 0) ? <EmptyState description="暂无自定义 Agent" /> : (
        <Row gutter={16}>
          {agents.map((a: any) => (
            <Col span={8} key={a.id}>
              <Card hoverable style={{ marginBottom: 16, cursor: 'pointer' }}
                onClick={() => navigate(`/agents/${a.id}`)}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8 }}>
                  <IconSettings style={{ color: 'var(--color-primary)' }} />
                  <Typography.Text bold>{a.name}</Typography.Text>
                  <Tag size="small" color={a.is_active ? 'green' : 'gray'}>
                    {a.is_active ? '启用' : '禁用'}
                  </Tag>
                </div>
                <Typography.Text style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
                  {a.description}
                </Typography.Text>
              </Card>
            </Col>
          ))}
        </Row>
      )}

      <Modal title="创建自定义 Agent" visible={showCreate} onOk={handleCreate}
        onCancel={() => setShowCreate(false)} style={{ width: 600 }}>
        <Form form={form} layout="vertical">
          <Form.Item label="名称" field="name" rules={[{ required: true }]}>
            <Input placeholder="Agent 名称" />
          </Form.Item>
          <Form.Item label="描述" field="description" rules={[{ required: true }]}>
            <Input placeholder="一句话描述 Agent 能力" />
          </Form.Item>
          <Form.Item label="System Prompt" field="systemPrompt" rules={[{ required: true }]}>
            <Input.TextArea placeholder="Agent 的系统提示词" rows={4} />
          </Form.Item>
          <Form.Item label="能力标签" field="capabilities">
            <Select mode="multiple" placeholder="选择或输入能力" allowCreate>
              {['coding', 'research', 'writing', 'analysis', 'translation'].map(c => (
                <Select.Option key={c} value={c}>{c}</Select.Option>
              ))}
            </Select>
          </Form.Item>
        </Form>
      </Modal>
    </div>
  )
}
