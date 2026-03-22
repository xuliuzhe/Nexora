import { Card, Form, Input, Select, Button, Switch, Space, Message, Modal } from '@arco-design/web-react'
import { IconDelete } from '@arco-design/web-react/icon'
import { useParams, useNavigate } from 'react-router'
import { useIpc } from '../../hooks'
import { IPC } from '../../../shared/ipcChannels'
import { LoadingState, ErrorState } from '../../components'

export default function AgentConfigPage() {
  const { id } = useParams<{ id: string }>()
  const navigate = useNavigate()
  const { data: agent, loading, error, refresh } = useIpc<any>(IPC.AGENT_CONFIG_GET, id)
  const [form] = Form.useForm()

  if (loading) return <LoadingState />
  if (error) return <ErrorState message={error.message} onRetry={refresh} />
  if (!agent) return <ErrorState message="Agent 不存在" />

  const handleSave = async () => {
    try {
      const values = await form.validate()
      await window.electronAPI.invoke(IPC.AGENT_CONFIG_UPDATE, id, values)
      Message.success('保存成功')
      refresh()
    } catch { /* validation */ }
  }

  const handleDelete = () => {
    Modal.confirm({
      title: '删除 Agent',
      content: '确定要删除此 Agent 配置吗？',
      onOk: async () => {
        await window.electronAPI.invoke(IPC.AGENT_CONFIG_DELETE, id)
        Message.success('已删除')
        navigate('/agents')
      }
    })
  }

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 16 }}>
        <h2 style={{ margin: 0 }}>{agent.name} 配置</h2>
        <Space>
          <Button type="primary" onClick={handleSave}>保存</Button>
          <Button status="danger" icon={<IconDelete />} onClick={handleDelete}>删除</Button>
        </Space>
      </div>

      <Card>
        <Form form={form} layout="vertical" initialValues={{
          name: agent.name,
          description: agent.description,
          systemPrompt: agent.system_prompt,
          capabilities: JSON.parse(agent.capabilities || '[]'),
          llmModel: agent.llm_model,
          isActive: agent.is_active === 1,
        }}>
          <Form.Item label="名称" field="name" rules={[{ required: true }]}>
            <Input />
          </Form.Item>
          <Form.Item label="描述" field="description" rules={[{ required: true }]}>
            <Input />
          </Form.Item>
          <Form.Item label="System Prompt" field="systemPrompt" rules={[{ required: true }]}>
            <Input.TextArea rows={6} />
          </Form.Item>
          <Form.Item label="能力标签" field="capabilities">
            <Select mode="multiple" allowCreate>
              {['coding', 'research', 'writing', 'analysis', 'translation'].map(c => (
                <Select.Option key={c} value={c}>{c}</Select.Option>
              ))}
            </Select>
          </Form.Item>
          <Form.Item label="LLM 模型" field="llmModel">
            <Input placeholder="留空使用默认模型" />
          </Form.Item>
          <Form.Item label="启用" field="isActive" triggerPropName="checked">
            <Switch />
          </Form.Item>
        </Form>
      </Card>
    </div>
  )
}
