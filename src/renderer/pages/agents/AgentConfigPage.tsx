import { useEffect, useState } from 'react'
import {
  Card, Form, Input, Select, Button, Switch, Space, Modal,
  InputNumber, Collapse, Divider,
} from '@arco-design/web-react'
import { IconDelete } from '@arco-design/web-react/icon'
import { useParams, useNavigate } from 'react-router'
import { useIpc } from '../../hooks'
import { IPC } from '../../../shared/ipcChannels'
import { LoadingState, ErrorState } from '../../components'

const TOOL_OPTIONS = [
  { value: 'run_command',         label: 'run_command' },
  { value: 'file_operation',      label: 'file_operation' },
  { value: 'http_request',        label: 'http_request' },
  { value: 'propose_skill_update', label: 'propose_skill_update' },
]

export default function AgentConfigPage() {
  const { id } = useParams<{ id: string }>()
  const navigate = useNavigate()

  const { data: agent, loading, error, refresh } = useIpc<any>(IPC.AGENT_CONFIG_GET, id)
  const { data: allSkillsRaw } = useIpc<any>(IPC.SKILL_LIST)
  const { data: boundSkillsRaw } = useIpc<any>(IPC.AGENT_SKILLS_LIST, id)

  const [form] = Form.useForm()
  // Track the initial bound skill IDs so we can diff on save
  const [initialSkillIds, setInitialSkillIds] = useState<string[]>([])

  const allSkills: any[] = Array.isArray(allSkillsRaw) ? allSkillsRaw : []
  const boundSkills: any[] = Array.isArray(boundSkillsRaw) ? boundSkillsRaw : []

  useEffect(() => {
    if (!agent) return

    let allowedTools: string[] = []
    try { allowedTools = JSON.parse(agent.allowed_tools || '[]') } catch { allowedTools = [] }

    let capabilities: string[] = []
    try { capabilities = JSON.parse(agent.capabilities || '[]') } catch { capabilities = [] }

    form.setFieldsValue({
      name:         agent.name,
      displayName:  agent.display_name || agent.name,
      avatar:       agent.avatar || '',
      description:  agent.description,
      systemPrompt: agent.system_prompt,
      capabilities,
      role:         agent.role || 'executor',
      llmProvider:  agent.llm_provider || '',
      llmModel:     agent.llm_model || '',
      llmBaseUrl:   agent.llm_base_url || '',
      allowedTools,
      execution:    agent.execution || 'main',
      maxToolRounds: agent.max_tool_rounds ?? 20,
      timeoutMs:    agent.timeout_ms ?? 300000,
      isActive:     agent.is_active === 1,
    })
  }, [agent, form])

  useEffect(() => {
    if (!boundSkills.length) return
    const ids = boundSkills.map((b: any) => b.skill_id)
    setInitialSkillIds(ids)
    form.setFieldsValue({ skillIds: ids })
  }, [boundSkillsRaw, form])

  if (loading) return <LoadingState />
  if (error) return <ErrorState message={error.message} onRetry={refresh} />
  if (!agent) return <ErrorState message="Agent 不存在" />

  const handleSave = async () => {
    try {
      const values = await form.validate()

      // Build agent update payload (agentRepo.update expects camelCase)
      const updateData: any = {
        name:          values.name,
        displayName:   values.displayName || values.name,
        avatar:        values.avatar || null,
        description:   values.description,
        systemPrompt:  values.systemPrompt,
        capabilities:  JSON.stringify(values.capabilities || []),
        role:          values.role,
        llmProvider:   values.llmProvider || null,
        llmModel:      values.llmModel || null,
        llmBaseUrl:    values.llmBaseUrl || null,
        allowedTools:  JSON.stringify(values.allowedTools || []),
        execution:     values.execution,
        maxToolRounds: values.maxToolRounds,
        timeoutMs:     values.timeoutMs,
        isActive:      values.isActive ? 1 : 0,
      }

      await window.electronAPI.invoke(IPC.AGENT_CONFIG_UPDATE, id, updateData)

      // Diff skill bindings: unbind removed, bind newly added
      const newSkillIds: string[] = values.skillIds || []
      const toUnbind = initialSkillIds.filter(sid => !newSkillIds.includes(sid))
      const toBind   = newSkillIds.filter(sid => !initialSkillIds.includes(sid))

      for (const skillId of toUnbind) {
        await window.electronAPI.invoke(IPC.AGENT_SKILLS_UNBIND, id, skillId)
      }
      for (const skillId of toBind) {
        await window.electronAPI.invoke(IPC.AGENT_SKILLS_BIND, id, skillId)
      }

      // Update local state so subsequent saves diff correctly
      setInitialSkillIds(newSkillIds)

      alert('✅ 保存成功')
      refresh()
    } catch { /* validation */ }
  }

  const handleDelete = () => {
    Modal.confirm({
      title: '删除 Agent',
      content: '确定要删除此 Agent 配置吗？',
      onOk: async () => {
        await window.electronAPI.invoke(IPC.AGENT_CONFIG_DELETE, id)
        alert('✅ 已删除')
        navigate('/agents')
      }
    })
  }

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 16 }}>
        <h2 style={{ margin: 0 }}>{agent.display_name || agent.name} 配置</h2>
        <Space>
          <Button type="primary" onClick={handleSave}>保存</Button>
          <Button status="danger" icon={<IconDelete />} onClick={handleDelete}>删除</Button>
        </Space>
      </div>

      <Card>
        <Form form={form} layout="vertical">

          {/* ── 基本信息 ── */}
          <Form.Item label="名称（唯一标识）" field="name" rules={[{ required: true }]}>
            <Input />
          </Form.Item>

          <Form.Item label="显示名称" field="displayName">
            <Input placeholder="用户友好的展示名称" />
          </Form.Item>

          <Form.Item label="头像" field="avatar">
            <Input placeholder="Emoji 或图片路径，例如 🤖" />
          </Form.Item>

          <Form.Item label="描述" field="description">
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

          <Form.Item label="角色" field="role">
            <Select>
              <Select.Option value="router">路由（Router）</Select.Option>
              <Select.Option value="executor">执行（Executor）</Select.Option>
              <Select.Option value="coordinator">协调（Coordinator）</Select.Option>
            </Select>
          </Form.Item>

          <Divider orientation="left" style={{ marginTop: 8, marginBottom: 8 }}>LLM 配置</Divider>

          <Form.Item label="LLM 提供商" field="llmProvider">
            <Input placeholder="留空使用全局配置（如 anthropic、openai）" />
          </Form.Item>

          <Form.Item label="LLM 模型" field="llmModel">
            <Input placeholder="留空使用全局配置（如 claude-3-5-sonnet-20241022）" />
          </Form.Item>

          <Form.Item label="LLM Base URL" field="llmBaseUrl">
            <Input placeholder="留空使用全局配置" />
          </Form.Item>

          <Divider orientation="left" style={{ marginTop: 8, marginBottom: 8 }}>Skill 与工具</Divider>

          <Form.Item label="绑定 Skill" field="skillIds">
            <Select
              mode="multiple"
              placeholder="选择要绑定的 Skill"
              filterOption={(inputValue, option) =>
                option?.props?.children?.toLowerCase().includes(inputValue.toLowerCase())
              }
            >
              {allSkills.map((s: any) => (
                <Select.Option key={s.id} value={s.id}>
                  {s.display_name || s.name}
                </Select.Option>
              ))}
            </Select>
          </Form.Item>

          <Form.Item label="Tool 权限" field="allowedTools">
            <Select mode="multiple" placeholder="选择允许使用的工具">
              {TOOL_OPTIONS.map(t => (
                <Select.Option key={t.value} value={t.value}>{t.label}</Select.Option>
              ))}
            </Select>
          </Form.Item>

          <Divider orientation="left" style={{ marginTop: 8, marginBottom: 8 }}>执行配置</Divider>

          <Form.Item label="执行模式" field="execution">
            <Select>
              <Select.Option value="main">主线程（Main）</Select.Option>
              <Select.Option value="worker">工作线程（Worker）</Select.Option>
            </Select>
          </Form.Item>

          <Form.Item label="启用" field="isActive" triggerPropName="checked">
            <Switch />
          </Form.Item>

          <Divider orientation="left" style={{ marginTop: 8, marginBottom: 8 }}>高级设置</Divider>

          <Collapse bordered={false} defaultActiveKey={[]}>
            <Collapse.Item header="展开高级设置" name="advanced">
              <Form.Item label="最大工具轮次（maxToolRounds）" field="maxToolRounds">
                <InputNumber min={1} max={100} style={{ width: '100%' }} />
              </Form.Item>
              <Form.Item label="超时时间（timeoutMs，毫秒）" field="timeoutMs">
                <InputNumber min={1000} step={1000} style={{ width: '100%' }} />
              </Form.Item>
            </Collapse.Item>
          </Collapse>

        </Form>
      </Card>
    </div>
  )
}
