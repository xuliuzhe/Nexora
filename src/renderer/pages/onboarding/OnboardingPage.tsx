import { Steps, Card, Form, Input, Button, Result, Space, Message } from '@arco-design/web-react'
import { IPC } from '../../../shared/ipcChannels'
import { useState } from 'react'
import { useNavigate } from 'react-router'

export default function OnboardingPage() {
  const [step, setStep] = useState(0)
  const [llmForm] = Form.useForm()
  const [feishuForm] = Form.useForm()
  const [userForm] = Form.useForm()
  const navigate = useNavigate()

  const steps = [
    { title: '配置 LLM', description: '设置 AI 模型后端' },
    { title: '配置飞书', description: '可选但推荐' },
    { title: '添加用户', description: '创建第一个用户' },
    { title: '完成', description: '开始使用' },
  ]

  const handleLLMNext = async () => {
    try {
      const values = await llmForm.validate()
      await window.electronAPI.invoke(IPC.SETTINGS_UPDATE, { llm: values })
      setStep(1)
    } catch { /* validation */ }
  }

  const handleFeishuNext = async () => {
    try {
      const values = feishuForm.getFieldsValue()
      if (values.appId) {
        await window.electronAPI.invoke(IPC.SETTINGS_UPDATE, {
          channels: [{ name: 'feishu', enabled: true, config: values }]
        })
      }
      setStep(2)
    } catch {
      setStep(2)
    }
  }

  const handleUserNext = async () => {
    try {
      const values = await userForm.validate()
      await window.electronAPI.invoke(IPC.USER_CREATE, values.name)
      Message.success('用户创建成功')
      setStep(3)
    } catch { /* validation */ }
  }

  const handleComplete = async () => {
    await window.electronAPI.invoke(IPC.ONBOARDING_COMPLETE)
    navigate('/')
  }

  return (
    <div style={{ maxWidth: 640, margin: '0 auto', padding: '40px 0' }}>
      <h2 style={{ textAlign: 'center', marginBottom: 32 }}>欢迎使用灵枢 Nexora</h2>

      <Steps current={step + 1} style={{ marginBottom: 32 }}>
        {steps.map((s, i) => (
          <Steps.Step key={i} title={s.title} description={s.description} />
        ))}
      </Steps>

      {step === 0 && (
        <Card title="配置 LLM 模型">
          <Form form={llmForm} layout="vertical">
            <Form.Item label="执行模型 API Key" field="executorApiKey"
              rules={[{ required: true, message: '请输入 API Key' }]}>
              <Input.Password placeholder="Claude API Key" />
            </Form.Item>
            <Form.Item label="执行模型 Base URL" field="executorBaseUrl">
              <Input placeholder="https://api.anthropic.com" />
            </Form.Item>
          </Form>
          <Button type="primary" onClick={handleLLMNext} long>下一步</Button>
        </Card>
      )}

      {step === 1 && (
        <Card title="配置飞书 Bot（可选）">
          <Form form={feishuForm} layout="vertical">
            <Form.Item label="飞书 App ID" field="appId">
              <Input placeholder="选填" />
            </Form.Item>
            <Form.Item label="飞书 App Secret" field="appSecret">
              <Input.Password placeholder="选填" />
            </Form.Item>
          </Form>
          <Space>
            <Button onClick={() => setStep(2)}>跳过</Button>
            <Button type="primary" onClick={handleFeishuNext}>下一步</Button>
          </Space>
        </Card>
      )}

      {step === 2 && (
        <Card title="添加第一个用户">
          <Form form={userForm} layout="vertical">
            <Form.Item label="用户名" field="name"
              rules={[{ required: true, message: '请输入用户名' }]}>
              <Input placeholder="用户名" />
            </Form.Item>
          </Form>
          <Button type="primary" onClick={handleUserNext} long>创建用户</Button>
        </Card>
      )}

      {step === 3 && (
        <Result status="success" title="设置完成！"
          subTitle="灵枢 Nexora 已准备就绪，开始使用吧。"
          extra={<Button type="primary" onClick={handleComplete}>进入控制台</Button>}
        />
      )}
    </div>
  )
}
