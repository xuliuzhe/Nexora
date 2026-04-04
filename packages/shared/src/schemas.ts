import { z } from "zod";

export const MessageSchema = z.object({
  role: z.enum(["user", "assistant", "system", "tool"]),
  content: z.string(),
  toolCallId: z.string().optional(),
});

export const ToolCallSchema = z.object({
  id: z.string(),
  name: z.string(),
  input: z.record(z.unknown()),
});

export const AgentConfigSchema = z.object({
  name: z.string(),
  description: z.string(),
  model: z.enum(["cheap", "expensive"]).default("cheap"),
  autoUpgrade: z.boolean().default(false),
  tools: z.array(z.string()).default([]),
  memoryScope: z.enum(["global", "project", "own"]).default("global"),
  systemPrompt: z.string().optional(),
  maxToolRounds: z.number().default(20),
  maxDepth: z.number().default(5),
});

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
});

export const WorkflowDefSchema = z.object({
  id: z.string(),
  name: z.string(),
  project: z.string().optional(),
  triggers: z.array(z.string()).default([]),
  steps: z.array(WorkflowStepSchema),
  onStepError: z.string().default("escalate_to_llm"),
  onComplete: z.string().default("notify_user"),
});

export const MemorySchema = z.object({
  scope: z.enum(["global", "project", "workflow", "agent"]),
  scopeId: z.string().optional(),
  category: z.enum(["preference", "knowledge", "experience"]),
  content: z.string(),
});

// ---------------------------------------------------------------------------
// Channel schemas
// ---------------------------------------------------------------------------

export const ChannelMetaSchema = z.object({
  _meta: z.literal(true),
  id: z.string(),
  name: z.string(),
  type: z.enum(["channel", "dm"]),
  description: z.string().optional(),
  members: z.array(z.string()),
  createdAt: z.string(),
  archived: z.boolean().optional(),
});

export const ChannelMessageSchema = z.object({
  id: z.string(),
  channelId: z.string(),
  parentId: z.string().optional(),
  sender: z.object({
    type: z.enum(["user", "agent"]),
    name: z.string(),
  }),
  content: z.string(),
  mentions: z.array(z.string()).default([]),
  role: z.enum(["user", "assistant", "system", "tool"]),
  createdAt: z.string(),
  replyCount: z.number().optional(),
});

export const SendMessageSchema = z.object({
  content: z.string().min(1),
  parentId: z.string().optional(),
  asTask: z.boolean().optional(),
});

// ---------------------------------------------------------------------------
// Task schemas
// ---------------------------------------------------------------------------

export const TaskStatusSchema = z.enum(["todo", "in_progress", "in_review", "done"]);

export const TaskSchema = z.object({
  id: z.number(),
  channelId: z.string(),
  status: TaskStatusSchema,
  description: z.string(),
  assignee: z.string().optional(),
  sourceMessageId: z.string().optional(),
  createdAt: z.string(),
  updatedAt: z.string(),
});

export const CreateTaskSchema = z.object({
  description: z.string().min(1),
  assignee: z.string().optional(),
  sourceMessageId: z.string().optional(),
});

export const UpdateTaskSchema = z.object({
  status: TaskStatusSchema.optional(),
  description: z.string().optional(),
  assignee: z.string().optional(),
});

// ---------------------------------------------------------------------------
// Channel creation
// ---------------------------------------------------------------------------

export const CreateChannelSchema = z.object({
  name: z.string().min(1),
  type: z.enum(["channel", "dm"]).default("channel"),
  description: z.string().optional(),
  members: z.array(z.string()).default([]),
});

export const UpdateChannelSchema = z.object({
  name: z.string().min(1).optional(),
  description: z.string().optional(),
  members: z.array(z.string()).optional(),
});

// ---------------------------------------------------------------------------
// Agent CRUD schemas
// ---------------------------------------------------------------------------

export const CreateAgentSchema = z.object({
  name: z
    .string()
    .regex(
      /^[a-z][a-z0-9_-]*$/,
      "Agent name: lowercase letters, digits, underscore, hyphen; must start with letter",
    ),
  description: z.string(),
  model: z.enum(["cheap", "expensive"]).default("cheap"),
  autoUpgrade: z.boolean().optional().default(false),
  tools: z.array(z.string()).default([]),
  memoryScope: z.enum(["global", "project", "own"]).default("global"),
  systemPrompt: z.string().optional(),
  maxToolRounds: z.number().optional().default(20),
  maxDepth: z.number().optional().default(5),
});

export const UpdateAgentSchema = z.object({
  description: z.string().optional(),
  model: z.enum(["cheap", "expensive"]).optional(),
  autoUpgrade: z.boolean().optional(),
  tools: z.array(z.string()).optional(),
  memoryScope: z.enum(["global", "project", "own"]).optional(),
  systemPrompt: z.string().optional(),
  maxToolRounds: z.number().optional(),
  maxDepth: z.number().optional(),
});

// ---------------------------------------------------------------------------
// Inferred types
// ---------------------------------------------------------------------------

export type AgentConfig = z.infer<typeof AgentConfigSchema>;
export type WorkflowDef = z.infer<typeof WorkflowDefSchema>;
export type WorkflowStep = z.infer<typeof WorkflowStepSchema>;
export type Memory = z.infer<typeof MemorySchema>;
