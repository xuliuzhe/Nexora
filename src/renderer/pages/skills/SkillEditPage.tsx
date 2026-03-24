import { useEffect } from 'react'
import { useParams, useNavigate } from 'react-router'
import { Card, Form, Input, Select, Switch, Button, Space } from '@arco-design/web-react'
import { IconLeft, IconHistory } from '@arco-design/web-react/icon'
import { useSkill, useSkillActions } from '../../hooks'
import { LoadingState, ErrorState } from '../../components'

export default function SkillEditPage() {
  const { id } = useParams<{ id: string }>()
  const navigate = useNavigate()
  const isNew = !id || id === 'new'

  const { data: skill, loading, error, refresh } = useSkill(isNew ? undefined : id)
  const { createSkill, updateSkill } = useSkillActions()
  const [form] = Form.useForm()

  useEffect(() => {
    if (!isNew && skill) {
      let tags: string[] = []
      try { tags = JSON.parse(skill.tags || '[]') } catch { tags = [] }
      form.setFieldsValue({
        name: skill.name,
        displayName: skill.display_name,
        description: skill.description,
        tags,
        content: skill.content,
        autoApprove: skill.auto_approve === 1 || skill.auto_approve === true,
      })
    }
  }, [skill, isNew, form])

  if (!isNew && loading) return <LoadingState />
  if (!isNew && error) return <ErrorState message={error.message} onRetry={refresh} />

  const handleSave = async () => {
    try {
      const values = await form.validate()
      if (isNew) {
        await createSkill({
          name: values.name,
          displayName: values.displayName,
          description: values.description,
          tags: values.tags || [],
          content: values.content,
        })
        alert('✅ Skill 创建成功')
        navigate('/skills')
      } else {
        await updateSkill(id!, {
          displayName: values.displayName,
          description: values.description,
          tags: values.tags || [],
          content: values.content,
          changeNote: values.changeNote,
          autoApprove: values.autoApprove,
        })
        alert('✅ 保存成功')
        refresh()
      }
    } catch { /* validation */ }
  }

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 16 }}>
        <Space>
          <Button
            type="text"
            icon={<IconLeft />}
            onClick={() => navigate('/skills')}
          >
            返回列表
          </Button>
          <h2 style={{ margin: 0 }}>{isNew ? '创建 Skill' : `编辑 Skill${skill ? `：${skill.display_name || skill.name}` : ''}`}</h2>
        </Space>
        <Space>
          {!isNew && (
            <Button
              icon={<IconHistory />}
              onClick={() => navigate(`/skills/${id}/versions`)}
            >
              版本历史
            </Button>
          )}
          <Button type="primary" onClick={handleSave}>保存</Button>
        </Space>
      </div>

      <Card>
        <Form form={form} layout="vertical">
          <Form.Item
            label="Skill 名称（唯一标识）"
            field="name"
            rules={[{ required: true, message: '请输入 Skill 名称' }]}
          >
            <Input
              placeholder="e.g. my_skill"
              disabled={!isNew}
            />
          </Form.Item>

          <Form.Item
            label="显示名称"
            field="displayName"
          >
            <Input placeholder="用户友好的显示名称" />
          </Form.Item>

          <Form.Item
            label="描述"
            field="description"
          >
            <Input placeholder="简要描述 Skill 的功能" />
          </Form.Item>

          <Form.Item
            label="标签"
            field="tags"
          >
            <Select
              mode="multiple"
              allowCreate
              placeholder="输入标签后回车添加"
            >
              {['coding', 'research', 'writing', 'analysis', 'tool'].map(t => (
                <Select.Option key={t} value={t}>{t}</Select.Option>
              ))}
            </Select>
          </Form.Item>

          <Form.Item
            label="Skill 内容（代码或提示词）"
            field="content"
            rules={[{ required: true, message: '请输入 Skill 内容' }]}
          >
            <Input.TextArea
              rows={20}
              style={{ fontFamily: 'monospace', fontSize: 13 }}
              placeholder="在此输入 Skill 的内容..."
            />
          </Form.Item>

          {!isNew && (
            <>
              <Form.Item
                label="变更说明"
                field="changeNote"
              >
                <Input placeholder="本次修改的说明（可选）" />
              </Form.Item>

              <Form.Item
                label="自动审核通过"
                field="autoApprove"
                triggerPropName="checked"
              >
                <Switch />
              </Form.Item>
            </>
          )}
        </Form>
      </Card>
    </div>
  )
}
