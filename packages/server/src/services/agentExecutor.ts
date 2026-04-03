import type { AgentConfig, Message } from "@nexora/shared";
import type { LLMClient } from "../engine/api/types.js";
import type { Tool } from "../engine/tools/types.js";
import type { QueryResult } from "../engine/query/types.js";
import type { MemoryScope } from "../memory/types.js";
import { queryEngine } from "../engine/query/queryEngine.js";
import { buildMemoryContext } from "../memory/context.js";
import { ToolRegistry } from "../engine/tools/registry.js";

export interface AgentExecutorDeps {
  cheapClient: LLMClient;
  expensiveClient: LLMClient;
  toolRegistry: ToolRegistry;
  memoryDir: string;
}

export interface ExecuteOptions {
  /** 当前项目名，用于 memoryScope="project" 时定位项目记忆 */
  project?: string;
}

/**
 * AgentExecutor 负责：
 * 1. 根据 AgentConfig 选择 cheap 或 expensive LLMClient
 * 2. 从 ToolRegistry 获取 agent 配置的工具
 * 3. 根据 memoryScope 加载记忆上下文注入 system prompt
 * 4. 创建 QueryEngine 配置并执行 query loop
 * 5. 返回 QueryResult
 */
export class AgentExecutor {
  constructor(private deps: AgentExecutorDeps) {}

  async execute(
    agentConfig: AgentConfig,
    messages: Message[],
    options?: ExecuteOptions,
  ): Promise<QueryResult> {
    const client =
      agentConfig.model === "expensive"
        ? this.deps.expensiveClient
        : this.deps.cheapClient;

    const tools: Tool[] = this.deps.toolRegistry.getByNames(agentConfig.tools);

    // 根据 memoryScope 构建记忆作用域
    const scopes = this.buildScopes(agentConfig, options);
    const memoryContext = await buildMemoryContext(scopes, this.deps.memoryDir);

    // 将记忆上下文拼接到 system prompt 前面
    const basePrompt = agentConfig.systemPrompt ?? "";
    const systemPrompt = memoryContext
      ? `${memoryContext}\n\n${basePrompt}`
      : basePrompt;

    return queryEngine(
      {
        client,
        tools,
        systemPrompt,
        maxToolRounds: agentConfig.maxToolRounds,
      },
      messages,
    );
  }

  private buildScopes(
    agentConfig: AgentConfig,
    options?: ExecuteOptions,
  ): MemoryScope[] {
    const scope = agentConfig.memoryScope ?? "global";

    switch (scope) {
      case "global":
        return [{ kind: "global" }];

      case "project":
        return [
          { kind: "global" },
          { kind: "project", scopeId: options?.project ?? "default" },
        ];

      case "own":
        return [
          { kind: "global" },
          { kind: "workflow", scopeId: agentConfig.name },
        ];
    }
  }
}
