import { useState } from 'react'
import { Tabs, Card, Form, Input, Button, Space, Message, Descriptions, Select } from '@arco-design/web-react'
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

  // 将后端配置转换为表单格式
  const initialLLMValues = {
    routerApiKey: settings?.llm?.router?.apiKeys?.[0] || '',
    routerBaseUrl: settings?.llm?.router?.baseUrl || 'http://localhost:8080',
    routerModel: settings?.llm?.router?.defaultModel || 'gpt-3.5-turbo',
    routerApiFormat: settings?.llm?.router?.apiFormat || 'openai',
    executorApiKey: settings?.llm?.executor?.apiKeys?.[0] || '',
    executorBaseUrl: settings?.llm?.executor?.baseUrl || 'https://api.anthropic.com',
    executorModel: settings?.llm?.executor?.defaultModel || 'claude-3-5-sonnet-20241022',
    executorApiFormat: settings?.llm?.executor?.apiFormat || 'openai',
  }

  const initialChannelValues = {
    feishuAppId: settings?.channels?.[0]?.config?.appId || '',
    feishuAppSecret: settings?.channels?.[0]?.config?.appSecret || '',
  }

  const handleTestLLM = async () => {
    setTesting(true)
    try {
      const result: any = await window.electronAPI.invoke(IPC.SETTINGS_TEST_LLM, llmForm.getFieldsValue())
      console.log('Test result:', result)

      if (result.success) {
        alert('✅ 测试成功\n\n' + result.message)
      } else {
        alert('❌ 测试失败\n\n' + result.message)
      }
    } catch (e: any) {
      console.error('Test error:', e)
      alert('❌ 连接测试异常\n\n' + (e.message || '未知错误'))
    } finally {
      setTesting(false)
    }
  }

  const handleSave = async () => {
    try {
      const llmValues = llmForm.getFieldsValue()
      const channelValues = channelForm.getFieldsValue()

      // 将表单值转换为后端配置格式
      await window.electronAPI.invoke(IPC.SETTINGS_UPDATE, {
        llm: {
          router: {
            provider: 'codeplan',
            apiKeys: llmValues.routerApiKey ? [llmValues.routerApiKey] : [],
            baseUrl: llmValues.routerBaseUrl || 'http://localhost:8080',
            defaultModel: llmValues.routerModel || 'gpt-3.5-turbo',
            apiFormat: llmValues.routerApiFormat || 'openai',
          },
          executor: {
            provider: 'claude',
            apiKeys: llmValues.executorApiKey ? [llmValues.executorApiKey] : [],
            baseUrl: llmValues.executorBaseUrl || 'https://api.anthropic.com',
            defaultModel: llmValues.executorModel || 'claude-3-5-sonnet-20241022',
            apiFormat: llmValues.executorApiFormat || 'openai',
          },
        },
        channels: [
          {
            name: 'feishu',
            enabled: !!(channelValues.feishuAppId && channelValues.feishuAppSecret),
            config: {
              appId: channelValues.feishuAppId || '',
              appSecret: channelValues.feishuAppSecret || '',
              verificationToken: '',
              encryptKey: '',
            },
          },
        ],
      })
      alert('✅ 设置已保存，重启应用后生效')
      refresh()
    } catch (e: any) {
      alert('❌ 保存失败：' + (e.message || '未知错误'))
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
            <Form form={llmForm} layout="vertical" initialValues={initialLLMValues}>
              <Form.Item label="执行模型 (Executor) API Key" field="executorApiKey">
                <Input.Password placeholder="Claude API Key 或代理 API Key" />
              </Form.Item>
              <Form.Item label="执行模型 Base URL" field="executorBaseUrl">
                <Input placeholder="https://api.anthropic.com" />
              </Form.Item>
              <Form.Item label="执行模型名称" field="executorModel">
                <Input placeholder="claude-3-5-sonnet-20241022" />
              </Form.Item>
              <Form.Item label="执行模型 API 格式" field="executorApiFormat">
                <Select placeholder="选择 API 格式">
                  <Select.Option value="openai">OpenAI 兼容 (HAI 等代理)</Select.Option>
                  <Select.Option value="claude">Anthropic 原生</Select.Option>
                </Select>
              </Form.Item>
              <Form.Item label="路由模型 (Router) API Key" field="routerApiKey">
                <Input.Password placeholder="CodePlan API Key" />
              </Form.Item>
              <Form.Item label="路由模型 Base URL" field="routerBaseUrl">
                <Input placeholder="http://localhost:8080" />
              </Form.Item>
              <Form.Item label="路由模型名称" field="routerModel">
                <Input placeholder="gpt-3.5-turbo" />
              </Form.Item>
              <Form.Item label="路由模型 API 格式" field="routerApiFormat">
                <Select placeholder="选择 API 格式">
                  <Select.Option value="openai">OpenAI 兼容</Select.Option>
                  <Select.Option value="claude">Anthropic 原生</Select.Option>
                </Select>
              </Form.Item>
            </Form>
            <Button type="outline" loading={testing} onClick={handleTestLLM}>测试连接</Button>
          </Card>
        </Tabs.TabPane>

        <Tabs.TabPane key="channel" title="渠道配置">
          <Card>
            <Form form={channelForm} layout="vertical" initialValues={initialChannelValues}>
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
