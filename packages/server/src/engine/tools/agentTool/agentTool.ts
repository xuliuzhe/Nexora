import { z } from "zod";
import { zodToJsonSchema } from "zod-to-json-schema";
import type { AgentConfig } from "@nexora/shared";
import type { Tool, ToolResult } from "../types.js";
import type { AgentRegistry } from "../../../agent/registry.js";
import type { AgentExecutor } from "../../../services/agentExecutor.js";

const agentToolInputSchema = z.object({
  agent: z.string().describe("The name of the agent to invoke"),
  task: z.string().describe("The task description for the agent"),
  context: z
    .string()
    .optional()
    .describe("Optional additional context for the agent"),
});

type AgentToolInput = z.infer<typeof agentToolInputSchema>;

const DEFAULT_MAX_DEPTH = 5;

export function createAgentTool(deps: {
  agentRegistry: AgentRegistry;
  agentExecutor: AgentExecutor;
  currentDepth?: number;
  maxDepth?: number;
}): Tool<AgentToolInput> {
  const {
    agentRegistry,
    agentExecutor,
    currentDepth = 0,
    maxDepth = DEFAULT_MAX_DEPTH,
  } = deps;

  async function call(input: AgentToolInput): Promise<ToolResult> {
    // 1. Check recursion depth
    if (currentDepth >= maxDepth) {
      return {
        success: false,
        output: "",
        error: `已达到最大 Agent 嵌套深度 (${maxDepth})，无法继续调用子 Agent。`,
      };
    }

    // 2. Resolve agent config
    const agentConfig = agentRegistry.get(input.agent);
    if (!agentConfig) {
      return {
        success: false,
        output: "",
        error: `Agent "${input.agent}" 未找到。可用的 Agent: ${agentRegistry
          .list()
          .map((a) => a.name)
          .join(", ")}`,
      };
    }

    // 3. Build messages
    let content = input.task;
    if (input.context) {
      content += `\n\n附加上下文:\n${input.context}`;
    }

    const messages = [{ role: "user" as const, content }];

    // 4. Execute sub-agent
    try {
      const result = await agentExecutor.execute(agentConfig, messages);
      return {
        success: true,
        output: result.content,
      };
    } catch (err) {
      return {
        success: false,
        output: "",
        error: err instanceof Error ? err.message : String(err),
      };
    }
  }

  return {
    name: "agent",
    description:
      "Invoke a sub-agent to handle a specialized task. Use this to delegate work to domain-specific agents (e.g., code-assistant, research-assistant).",
    inputSchema: agentToolInputSchema,
    call,
    isConcurrencySafe: true,
    isReadOnly: false,
    dangerLevel: "normal",
    toJSON() {
      return {
        name: "agent",
        description:
          "Invoke a sub-agent to handle a specialized task. Use this to delegate work to domain-specific agents (e.g., code-assistant, research-assistant).",
        input_schema: zodToJsonSchema(agentToolInputSchema, {
          target: "openApi3",
        }) as Record<string, unknown>,
      };
    },
  };
}
