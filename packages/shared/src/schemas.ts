import { z } from "zod"

// ---------------------------------------------------------------------------
// Agent schemas
// ---------------------------------------------------------------------------

export const AgentConfigSchema = z.object({
  name: z.string(),
  displayName: z.string().optional(), // 显示名称（中文等）
  description: z.string(),
  skills: z.array(z.string()).default([]),
  model: z.enum(["cheap", "standard", "expensive"]).default("cheap"),
  tools: z.array(z.string()).optional(),
})

export const CreateAgentSchema = z.object({
  name: z
    .string()
    .regex(
      /^[a-z][a-z0-9_-]*$/,
      "Agent name: lowercase letters, digits, underscore, hyphen; must start with letter",
    ),
  displayName: z.string().optional(), // 显示名称
  description: z.string(),
  skills: z.array(z.string()).default([]),
  model: z.enum(["cheap", "standard", "expensive"]).default("cheap"),
  tools: z.array(z.string()).optional(),
  systemPrompt: z.string().optional(),
})

export const UpdateAgentSchema = z.object({
  displayName: z.string().optional(),
  description: z.string().optional(),
  skills: z.array(z.string()).optional(),
  model: z.enum(["cheap", "standard", "expensive"]).optional(),
  tools: z.array(z.string()).optional(),
})

// ---------------------------------------------------------------------------
// Channel schemas
// ---------------------------------------------------------------------------

export const ChannelFeishuConfigSchema = z.object({
  appId: z.string(),   // 飞书机器人 App ID
  chatId: z.string(),  // 绑定的飞书群 ID
})

export const ChannelMetaSchema = z.object({
  _meta: z.literal(true),
  id: z.string().uuid(),
  name: z.string(),
  description: z.string().optional(),
  type: z.enum(["channel", "dm"]),
  members: z.array(z.string()),
  dmAgent: z.string().optional(),
  projectDir: z.string().optional(), // 绑定的项目目录
  feishu: ChannelFeishuConfigSchema.optional(), // 飞书机器人绑定
  createdAt: z.string(),
  archived: z.boolean().default(false),
})

export const CreateChannelSchema = z.object({
  name: z.string().min(1),
  type: z.enum(["channel", "dm"]).default("channel"),
  members: z.array(z.string()).default([]),
  dmAgent: z.string().optional(),
  projectDir: z.string().optional(), // 绑定的项目目录
  feishu: ChannelFeishuConfigSchema.optional(), // 飞书机器人绑定
})

// ---------------------------------------------------------------------------
// Message schemas
// ---------------------------------------------------------------------------

export const MessageAuthorSchema = z.object({
  type: z.enum(["user", "agent", "system"]),
  name: z.string(),
  displayName: z.string().optional(),
  description: z.string().optional(),
})

export const ToolCallRecordSchema = z.object({
  id: z.string(),
  toolName: z.string(),
  input: z.unknown(),
  output: z.string(),
  success: z.boolean(),
  timestamp: z.string(),
})

export const MessageMetadataSchema = z.object({
  handoffTo: z.string().optional(),
  handoffFrom: z.string().optional(),
  handoffReason: z.string().optional(),
  taskId: z.string().optional(),
  toolCalls: z.array(ToolCallRecordSchema).optional(),
  // Delegation metadata
  delegatedBy: z.string().optional(),
  delegateDepth: z.number().optional(),
  fullTask: z.string().optional(),
  // Streaming metadata
  streaming: z.boolean().optional(),
})

export const MessageSchema = z.object({
  id: z.string(),
  channelId: z.string(),
  threadId: z.string().optional(),
  author: MessageAuthorSchema,
  content: z.string(),
  messageType: z.enum(["text", "handoff", "summary", "system", "delegate", "delegate_result"]),
  mentions: z.array(z.string()),
  metadata: MessageMetadataSchema.optional(),
  createdAt: z.string(),
})

export const SendMessageSchema = z.object({
  content: z.string().min(1),
  threadId: z.string().optional(),
  mentions: z.array(z.string()).default([]),
  messageType: z.enum(["text", "handoff", "summary", "system", "delegate", "delegate_result"]).default("text"),
  asTask: z.boolean().default(false),
})

// ---------------------------------------------------------------------------
// Task schemas
// ---------------------------------------------------------------------------

export const TaskStatusSchema = z.enum([
  "todo",
  "executing",
  "verifying",
  "fixing",
  "done",
  "blocked",
  "escalated",
])

export const TaskSchema = z.object({
  id: z.string(),
  channelId: z.string(),
  title: z.string(),
  description: z.string(),
  acceptanceCriteria: z.array(z.string()).default([]),
  status: TaskStatusSchema,
  assignee: z.string().optional(),
  verifier: z.string().optional(),
  parentTaskId: z.string().optional(),
  dependsOn: z.array(z.string()).default([]),
  previousStatus: z.string().optional(),
  verifyCount: z.number().default(0),
  maxVerifyAttempts: z.number().default(3),
  evidence: z.array(z.string()).default([]),
  createdAt: z.string(),
  updatedAt: z.string(),
})

export const CreateTaskSchema = z.object({
  title: z.string().min(1),
  description: z.string().min(1),
  acceptanceCriteria: z.array(z.string()).default([]),
  assignee: z.string().optional(),
  verifier: z.string().optional(),
  parentTaskId: z.string().optional(),
  dependsOn: z.array(z.string()).default([]),
  maxVerifyAttempts: z.number().default(3),
})

export const UpdateTaskSchema = z.object({
  title: z.string().optional(),
  description: z.string().optional(),
  acceptanceCriteria: z.array(z.string()).optional(),
  status: TaskStatusSchema.optional(),
  assignee: z.string().optional(),
  verifier: z.string().optional(),
  dependsOn: z.array(z.string()).optional(),
  evidence: z.array(z.string()).optional(),
  verifyCount: z.number().optional(),
  maxVerifyAttempts: z.number().optional(),
})

// ---------------------------------------------------------------------------
// Skill schemas
// ---------------------------------------------------------------------------

export const SkillFrontmatterSchema = z.object({
  name: z.string().max(64),
  description: z.string().max(1024),
  version: z.string().optional(),
  tags: z.array(z.string()).default([]),
  category: z.string().optional(),
})

export const SkillIndexEntrySchema = z.object({
  name: z.string(),
  description: z.string(),
  category: z.string().optional(),
  tags: z.array(z.string()),
  path: z.string(),
})

export const SkillFullSchema = z.object({
  name: z.string(),
  description: z.string(),
  version: z.string().optional(),
  category: z.string().optional(),
  tags: z.array(z.string()),
  path: z.string(),
  content: z.string(),
  references: z.array(z.string()).default([]),
})

export type SkillFrontmatter = z.infer<typeof SkillFrontmatterSchema>
export type SkillIndexEntry = z.infer<typeof SkillIndexEntrySchema>
export type SkillFull = z.infer<typeof SkillFullSchema>

// ---------------------------------------------------------------------------
// Workflow schemas (kept from v2 for v3.1 compatibility)
// ---------------------------------------------------------------------------

export const WorkflowStepSchema = z.object({
  name: z.string(),
  type: z.enum(["script", "tool", "command", "llm_decision"]).default("script"),
  script: z.string().optional(),
  tool: z.string().optional(),
  command: z.string().optional(),
  args: z.record(z.unknown()).optional(),
  expect: z.union([z.string(), z.record(z.unknown())]).optional(),
  concurrent: z.boolean().default(false),
  timeout: z.string().optional(),
})

export const WorkflowDefSchema = z.object({
  id: z.string(),
  name: z.string(),
  project: z.string().optional(),
  triggers: z.array(z.string()).default([]),
  steps: z.array(WorkflowStepSchema),
  onStepError: z.string().default("escalate_to_llm"),
  onComplete: z.string().default("notify_user"),
})

// ---------------------------------------------------------------------------
// System Settings schemas
// ---------------------------------------------------------------------------

export const UserProfileSchema = z.object({
  name: z.string().default("User"),
  displayName: z.string().optional(),
  email: z.string().email().optional(),
  avatar: z.string().optional(), // URL or emoji
})

export const LLMProviderConfigSchema = z.object({
  provider: z.enum(["anthropic", "openai", "openai-compat"]),
  apiKey: z.string().min(1),
  baseUrl: z.string().optional(),
  model: z.string(),
})

export const SystemSettingsSchema = z.object({
  // 用户信息
  user: UserProfileSchema.default({}),

  // 增强功能开关
  features: z.object({
    taskPlanning: z.boolean().default(false),    // 任务规划
    inferRouting: z.boolean().default(false),    // 推理路由
    reflection: z.boolean().default(false),      // 反思系统
  }).default({}),

  // LLM 配置（启用增强功能时需要）
  llm: z.object({
    cheap: LLMProviderConfigSchema.optional(),
    standard: LLMProviderConfigSchema.optional(),
    expensive: LLMProviderConfigSchema.optional(),
  }).optional(),

  // Claude Code 路径
  claudeCodePath: z.string().optional(),
})

export const UpdateSystemSettingsSchema = SystemSettingsSchema.partial()

// ---------------------------------------------------------------------------
// Inferred types
// ---------------------------------------------------------------------------

export type ChannelMeta = z.infer<typeof ChannelMetaSchema>
export type WorkflowDef = z.infer<typeof WorkflowDefSchema>
export type WorkflowStep = z.infer<typeof WorkflowStepSchema>
export type LLMProviderConfig = z.infer<typeof LLMProviderConfigSchema>
export type SystemSettings = z.infer<typeof SystemSettingsSchema>
export type UpdateSystemSettings = z.infer<typeof UpdateSystemSettingsSchema>
export type UserProfile = z.infer<typeof UserProfileSchema>
