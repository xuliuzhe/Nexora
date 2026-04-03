import type { AgentConfig, Message } from "@nexora/shared";
import type { LLMClient } from "../engine/api/types.js";
import type { Tool } from "../engine/tools/types.js";
import type { QueryResult } from "../engine/query/types.js";
import { queryEngine } from "../engine/query/queryEngine.js";
import { ToolRegistry } from "../engine/tools/registry.js";

export interface AgentExecutorDeps {
  cheapClient: LLMClient;
  expensiveClient: LLMClient;
  toolRegistry: ToolRegistry;
}

/**
 * AgentExecutor 负责：
 * 1. 根据 AgentConfig 选择 cheap 或 expensive LLMClient
 * 2. 从 ToolRegistry 获取 agent 配置的工具
 * 3. 创建 QueryEngine 配置并执行 query loop
 * 4. 返回 QueryResult
 */
export class AgentExecutor {
  constructor(private deps: AgentExecutorDeps) {}

  async execute(
    agentConfig: AgentConfig,
    messages: Message[],
  ): Promise<QueryResult> {
    const client =
      agentConfig.model === "expensive"
        ? this.deps.expensiveClient
        : this.deps.cheapClient;

    const tools: Tool[] = this.deps.toolRegistry.getByNames(agentConfig.tools);

    return queryEngine(
      {
        client,
        tools,
        systemPrompt: agentConfig.systemPrompt ?? "",
        maxToolRounds: agentConfig.maxToolRounds,
      },
      messages,
    );
  }
}
