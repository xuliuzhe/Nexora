import { useState } from 'react'
import { Tabs, Card, Form, Input, Button, Space, Message, Descriptions } from '@arco-design/web-react'
import { useIpc } from '../../hooks'
import { IPC } from '../../../shared/ipcChannels'
import { LoadingState, ErrorState } from '../../components'

export default function SettingsPage() {
  const { data: settings, loading, error, refresh } = useIpc<any>(IPC.SETTINGS_GET)
  const { data: health } = useIpc<any>(IPC.HEALTH_CHECK, undefined, { refreshInterval: 30000 })
  const [llmForm] = Form.useForm()
  const [channelForm] = Form.useForm()
  const [testing, setTesting] = useState(false)

  if (loading) return <LoadingState />
  if (error) return <ErrorState message={error.message} onRetry={refresh} />

  const handleTestLLM = async () => {
    setTesting(true)
    try {
      const result: any = await window.electronAPI.invoke(IPC.SETTINGS_TEST_LLM, llmForm.getFieldsValue())
      if (result.success) {
        Message.success({ content: result.message, duration: 5000 })
      } else {
        Message.error({ content: result.message, duration: 8000 })
      }
    } catch (e: any) {
      Message.error(e.message || '连接测试失败')
    } finally {
      setTesting(false)
    }
  }

  const handleSave = async () => {
    try {
      await window.electronAPI.invoke(IPC.SETTINGS_UPDATE, {
        llm: llmForm.getFieldsValue(),
        channel: channelForm.getFieldsValue(),
      })
      Message.success('设置已保存')
      refresh()
    } catch {
      Message.error('保存失败')
    }
  }

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 16 }}>
        <h2 style={{ margin: 0 }}>设置</h2>
        <Button type="primary" onClick={handleSave}>保存设置</Button>
      </div>

      <Tabs defaultActiveTab="llm">
        <Tabs.TabPane key="llm" title="LLM 配置">
          <Card>
            <Form form={llmForm} layout="vertical" initialValues={settings?.llm || {}}>
              <Form.Item label="路由模型 (Router) API Key" field="routerApiKey">
                <Input.Password placeholder="CodePlan API Key" />
              </Form.Item>
              <Form.Item label="路由模型 Base URL" field="routerBaseUrl">
                <Input placeholder="https://api.codeplan.ai" />
              </Form.Item>
              <Form.Item label="执行模型 (Executor) API Key" field="executorApiKey">
                <Input.Password placeholder="Claude API Key" />
              </Form.Item>
              <Form.Item label="执行模型 Base URL" field="executorBaseUrl">
                <Input placeholder="https://api.anthropic.com" />
              </Form.Item>
              <Form.Item label="执行模型名称" field="executorModel">
                <Input placeholder="claude-sonnet-4-20250514" />
              </Form.Item>
            </Form>
            <Button type="outline" loading={testing} onClick={handleTestLLM}>测试连接</Button>
          </Card>
        </Tabs.TabPane>

        <Tabs.TabPane key="channel" title="渠道配置">
          <Card>
            <Form form={channelForm} layout="vertical" initialValues={settings?.channels?.[0]?.config || {}}>
              <Form.Item label="飞书 App ID" field="feishuAppId">
                <Input placeholder="飞书应用 App ID" />
              </Form.Item>
              <Form.Item label="飞书 App Secret" field="feishuAppSecret">
                <Input.Password placeholder="飞书应用 App Secret" />
              </Form.Item>
            </Form>
          </Card>
        </Tabs.TabPane>

        <Tabs.TabPane key="system" title="系统">
          <Card title="系统状态">
            {health ? (
              <Descriptions column={2} data={[
                { label: '状态', value: health.status },
                { label: '运行时间', value: `${Math.floor(health.uptime / 60)} 分钟` },
                { label: '内存使用', value: `${Math.round(health.memory?.heapUsed / 1024 / 1024)} MB` },
              ]} />
            ) : (
              <div>加载中...</div>
            )}
          </Card>
        </Tabs.TabPane>
      </Tabs>
    </div>
  )
}
