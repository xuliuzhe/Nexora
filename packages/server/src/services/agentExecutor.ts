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
 * 判断 cheap 模型执行结果是否需要升级到 expensive 模型。
 * 触发条件（任一满足即升级）：
 * 1. content 包含失败关键词
 * 2. toolResults 中有连续 3 个失败
 * 3. outputTokens > 4000 但 content 为空
 */
export function shouldUpgrade(result: QueryResult): boolean {
  // 条件 1：content 包含失败关键词
  const failureKeywords = [
    "I cannot",
    "I'm unable",
    "I am unable",
    "无法完成",
    "超出能力",
  ];
  if (
    result.content &&
    failureKeywords.some((kw) =>
      result.content.toLowerCase().includes(kw.toLowerCase()),
    )
  ) {
    return true;
  }

  // 条件 2：toolResults 中有连续 3 个失败
  if (result.toolResults.length >= 3) {
    let consecutiveFailures = 0;
    for (const tr of result.toolResults) {
      if (!tr.success) {
        consecutiveFailures++;
        if (consecutiveFailures >= 3) return true;
      } else {
        consecutiveFailures = 0;
      }
    }
  }

  // 条件 3：消耗了大量 token 但没有产出有意义的内容
  if (result.usage.outputTokens > 4000 && !result.content.trim()) {
    return true;
  }

  return false;
}

/**
 * AgentExecutor 负责：
 * 1. 根据 AgentConfig 选择 cheap 或 expensive LLMClient
 * 2. 从 ToolRegistry 获取 agent 配置的工具
 * 3. 根据 memoryScope 加载记忆上下文注入 system prompt
 * 4. 创建 QueryEngine 配置并执行 query loop
 * 5. 当 autoUpgrade=true 且 cheap 模型失败时，自动升级到 expensive 模型
 * 6. 返回 QueryResult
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

    const result = await queryEngine(
      {
        client,
        tools,
        systemPrompt,
        maxToolRounds: agentConfig.maxToolRounds,
      },
      messages,
    );

    // autoUpgrade: cheap 模型执行失败时，自动升级到 expensive 模型重新执行
    if (
      agentConfig.autoUpgrade &&
      agentConfig.model === "cheap" &&
      shouldUpgrade(result)
    ) {
      return queryEngine(
        {
          client: this.deps.expensiveClient,
          tools,
          systemPrompt,
          maxToolRounds: agentConfig.maxToolRounds,
        },
        messages,
      );
    }

    return result;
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
