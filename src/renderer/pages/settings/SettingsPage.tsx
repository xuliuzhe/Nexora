import { useState } from 'react'
import { Tabs, Card, Form, Input, Button, Space, Descriptions, Select, Message } from '@arco-design/web-react'
import { useIpc } from '../../hooks'
import { IPC } from '../../../shared/ipcChannels'
import { LoadingState, ErrorState } from '../../components'

export default function SettingsPage() {
  const { data: settings, loading, error, refresh } = useIpc<any>(IPC.SETTINGS_GET)
  const { data: health } = useIpc<any>(IPC.HEALTH_CHECK, undefined, { refreshInterval: 30000 })
  const { data: profileStatus, refresh: refreshProfileStatus } = useIpc<any>(IPC.AGENT_PROFILE_STATUS)
  const [llmForm] = Form.useForm()
  const [channelForm] = Form.useForm()
  const [testing, setTesting] = useState(false)
  const [profileLoading, setProfileLoading] = useState(false)

  if (loading) return <LoadingState />
  if (error) return <ErrorState message={error.message} onRetry={refresh} />

  // 将后端配置转换为表单格式
  const initialLLMValues = {
    executorProvider: settings?.llm?.executor?.provider || 'claude',
    executorApiKey: settings?.llm?.executor?.apiKeys?.[0] || '',
    executorBaseUrl: settings?.llm?.executor?.baseUrl || 'https://api.anthropic.com',
    executorModel: settings?.llm?.executor?.defaultModel || 'claude-3-5-sonnet-20241022',
    executorApiFormat: settings?.llm?.executor?.apiFormat || 'claude',
    routerProvider: settings?.llm?.router?.provider || 'codeplan',
    routerApiKey: settings?.llm?.router?.apiKeys?.[0] || '',
    routerBaseUrl: settings?.llm?.router?.baseUrl || 'http://localhost:8080',
    routerModel: settings?.llm?.router?.defaultModel || 'gpt-3.5-turbo',
    routerApiFormat: settings?.llm?.router?.apiFormat || 'openai',
  }

  const initialChannelValues = {
    feishuAppId: settings?.channels?.[0]?.config?.appId || '',
    feishuAppSecret: settings?.channels?.[0]?.config?.appSecret || '',
  }

  const handleTestLLM = async () => {
    setTesting(true)
    try {
      const values = llmForm.getFieldsValue()
      const result: any = await window.electronAPI.invoke(IPC.SETTINGS_TEST_LLM, values)
      console.log('Test result:', result)

      if (result.success) {
        alert('测试成功！\n\n' + result.message)
      } else {
        alert('测试失败\n\n' + result.message)
      }
    } catch (e: any) {
      console.error('Test error:', e)
      alert('连接测试异常\n\n' + (e.message || '未知错误'))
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
            provider: llmValues.routerProvider || 'codeplan',
            apiKeys: llmValues.routerApiKey ? [llmValues.routerApiKey] : [],
            baseUrl: llmValues.routerBaseUrl || 'http://localhost:8080',
            defaultModel: llmValues.routerModel || 'gpt-3.5-turbo',
            apiFormat: llmValues.routerApiFormat || 'openai',
          },
          executor: {
            provider: llmValues.executorProvider || 'claude',
            apiKeys: llmValues.executorApiKey ? [llmValues.executorApiKey] : [],
            baseUrl: llmValues.executorBaseUrl || 'https://api.anthropic.com',
            defaultModel: llmValues.executorModel || 'claude-3-5-sonnet-20241022',
            apiFormat: llmValues.executorApiFormat || 'claude',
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
      alert('设置已保存，重启应用后生效')
      refresh()
    } catch (e: any) {
      alert('保存失败：' + (e.message || '未知错误'))
    }
  }

  const handleScaffold = async () => {
    setProfileLoading(true)
    try {
      const result: any = await window.electronAPI.invoke(IPC.AGENT_PROFILE_SCAFFOLD)
      if (result.success) {
        Message.success(`初始化完成！创建 ${result.created} 个 Agent`)
      } else {
        Message.error(`初始化失败：${result.error}`)
      }
      refreshProfileStatus()
    } catch (e: any) {
      Message.error(`初始化失败：${e.message}`)
    } finally {
      setProfileLoading(false)
    }
  }

  const handleReloadProfiles = async () => {
    setProfileLoading(true)
    try {
      const result: any = await window.electronAPI.invoke(IPC.AGENT_PROFILE_RELOAD)
      if (result.success) {
        Message.success(`重新加载完成！创建 ${result.created}，更新 ${result.updated}，同步技能 ${result.localSkillsSynced}`)
      } else {
        Message.error(`重新加载失败：${result.error}`)
      }
      refreshProfileStatus()
    } catch (e: any) {
      Message.error(`重新加载失败：${e.message}`)
    } finally {
      setProfileLoading(false)
    }
  }

  const handleOpenDir = async () => {
    await window.electronAPI.invoke(IPC.AGENT_PROFILE_OPEN_DIR)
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
            <div style={{ marginBottom: 24, padding: 16, background: 'var(--color-fill-2)', borderRadius: 8 }}>
              <p style={{ margin: 0, fontSize: 13, color: 'var(--color-text-2)' }}>
                <strong>自动降级说明：</strong>如果路由模型未配置，将自动使用执行模型；如果执行模型未配置，将使用路由模型。建议至少配置一个模型。
              </p>
            </div>

            <Form form={llmForm} layout="vertical" initialValues={initialLLMValues}>
              <h3 style={{ marginTop: 0, marginBottom: 16 }}>执行模型 (Executor) - 用于实际任务执行</h3>

              <Form.Item label="Provider" field="executorProvider">
                <Select placeholder="选择 Provider">
                  <Select.Option value="claude">Anthropic Claude</Select.Option>
                  <Select.Option value="openai">OpenAI</Select.Option>
                  <Select.Option value="codeplan">CodePlan (兼容格式)</Select.Option>
                </Select>
              </Form.Item>

              <Form.Item label="API Key" field="executorApiKey">
                <Input.Password placeholder="sk-ant-..." />
              </Form.Item>

              <Form.Item label="Base URL" field="executorBaseUrl">
                <Input placeholder="https://api.anthropic.com" />
              </Form.Item>

              <Form.Item label="模型名称" field="executorModel">
                <Input placeholder="claude-3-5-sonnet-20241022" />
              </Form.Item>

              <Form.Item label="API 格式" field="executorApiFormat">
                <Select placeholder="选择 API 格式">
                  <Select.Option value="claude">Anthropic 原生格式</Select.Option>
                  <Select.Option value="openai">OpenAI 兼容格式 (HAI 等代理)</Select.Option>
                </Select>
              </Form.Item>

              <div style={{ height: 1, background: 'var(--color-border)', margin: '24px 0' }} />

              <h3 style={{ marginBottom: 16 }}>路由模型 (Router) - 用于意图分类（可选）</h3>

              <Form.Item label="Provider" field="routerProvider">
                <Select placeholder="选择 Provider">
                  <Select.Option value="codeplan">CodePlan (推荐)</Select.Option>
                  <Select.Option value="openai">OpenAI</Select.Option>
                  <Select.Option value="claude">Anthropic Claude</Select.Option>
                </Select>
              </Form.Item>

              <Form.Item label="API Key" field="routerApiKey">
                <Input.Password placeholder="留空则使用执行模型" />
              </Form.Item>

              <Form.Item label="Base URL" field="routerBaseUrl">
                <Input placeholder="http://localhost:8080" />
              </Form.Item>

              <Form.Item label="模型名称" field="routerModel">
                <Input placeholder="gpt-3.5-turbo" />
              </Form.Item>

              <Form.Item label="API 格式" field="routerApiFormat">
                <Select placeholder="选择 API 格式">
                  <Select.Option value="openai">OpenAI 兼容格式 (推荐)</Select.Option>
                  <Select.Option value="claude">Anthropic 原生格式</Select.Option>
                </Select>
              </Form.Item>
            </Form>

            <Space>
              <Button type="outline" loading={testing} onClick={handleTestLLM}>测试连接</Button>
              <Button type="primary" onClick={handleSave}>保存配置</Button>
            </Space>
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

        <Tabs.TabPane key="agent-workspace" title="Agent 工作区">
          <Card title="Agent Profile 目录" style={{ marginBottom: 16 }}>
            <Descriptions
              column={2}
              layout="inline-horizontal"
              data={[
                { label: '状态', value: profileStatus?.initialized ? '已初始化' : '未初始化' },
                { label: '根路径', value: profileStatus?.rootPath || '未配置' },
                { label: 'Agent 数量', value: String(profileStatus?.agentCount ?? 0) },
                ...(profileStatus?.errors?.length > 0 ? [{ label: '错误数', value: String(profileStatus.errors.length) }] : []),
              ]}
            />

            {profileStatus?.errors?.length > 0 && (
              <div style={{ marginTop: 12, padding: 12, background: 'var(--color-danger-light-1)', borderRadius: 6, fontSize: 12 }}>
                {profileStatus.errors.map((e: string, i: number) => (
                  <div key={i}>{e}</div>
                ))}
              </div>
            )}

            <Space style={{ marginTop: 16 }}>
              {!profileStatus?.initialized && (
                <Button type="primary" loading={profileLoading} onClick={handleScaffold}>
                  初始化目录结构
                </Button>
              )}
              <Button type="outline" loading={profileLoading} onClick={handleReloadProfiles}>
                重新加载文件
              </Button>
              <Button onClick={handleOpenDir}>
                打开目录
              </Button>
            </Space>
          </Card>

          <Card title="说明">
            <div style={{ fontSize: 13, color: 'var(--color-text-2)', lineHeight: 1.8 }}>
              <p>Agent 工作区是一个文件目录，包含每个 Agent 的 profile.md（配置）和 skills/（技能）文件。</p>
              <p>目录结构通过 subordinates/ 子目录表达组织层级（CEO → 经理 → 员工）。</p>
              <p>文件作为 source of truth，启动时自动同步到数据库。你可以直接编辑 profile.md 文件来修改 Agent 配置。</p>
              <p>修改工作区路径后需要重启应用生效。</p>
            </div>
          </Card>
        </Tabs.TabPane>

        <Tabs.TabPane key="system" title="系统">
          <Card title="系统状态" style={{ marginBottom: 16 }}>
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

          <Card title="当前 LLM 配置">
            <Descriptions
              column={1}
              layout="inline-horizontal"
              data={[
                {
                  label: '执行模型',
                  value: settings?.llm?.executor?.apiKeys?.[0]
                    ? `${settings.llm.executor.provider} - ${settings.llm.executor.defaultModel}`
                    : '未配置'
                },
                {
                  label: '路由模型',
                  value: settings?.llm?.router?.apiKeys?.[0]
                    ? `${settings.llm.router.provider} - ${settings.llm.router.defaultModel}`
                    : '未配置（将使用执行模型）'
                },
              ]}
            />
            <div style={{ marginTop: 12, padding: 12, background: 'var(--color-fill-1)', borderRadius: 6, fontSize: 12, color: 'var(--color-text-3)' }}>
              提示：修改配置后需要重启应用才能生效
            </div>
          </Card>
        </Tabs.TabPane>
      </Tabs>
    </div>
  )
}
