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

export type AgentConfig = z.infer<typeof AgentConfigSchema>;
export type WorkflowDef = z.infer<typeof WorkflowDefSchema>;
export type WorkflowStep = z.infer<typeof WorkflowStepSchema>;
export type Memory = z.infer<typeof MemorySchema>;
