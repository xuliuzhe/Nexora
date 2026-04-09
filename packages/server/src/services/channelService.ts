import type { Message, Task } from "@nexora/shared";
import type { ChannelStore } from "../storage/channel.js";
import type { TaskStore } from "../storage/task.js";
import type { ModelConfig, LLMSettings, PromptContext } from "./agentRunner.js";
import { buildSystemPrompt, resolveModel } from "./agentRunner.js";
import { runAgentQuery } from "./sdkAgent.js";
import type { HandoffTracker } from "./handoff.js";
import { parseMentions, type AgentNameMapping } from "./mentionParser.js";
import { dispatchMessage } from "./dispatcher.js";
import { broadcast } from "../routes/ws.js";
import { loadAgent, loadAllAgents } from "../agent/loader.js";
import { TaskPlanner, type MentionedAgent } from "./taskPlanner.js";
import { TaskOrchestrator } from "./taskOrchestrator.js";
import { buildSkillsPromptBlock } from "../skills/tools.js";
import { TodoStore } from "../planning/index.js";
import { MemoryStore } from "../memory/index.js";
import { getMemoryDir } from "../storage/paths.js";
import { join } from "node:path";
import {
  estimateTokens,
  estimateMessagesTokens,
  getModelContextLimit,
  COMPRESSION_THRESHOLD,
  PROTECT_LAST_N,
} from "../context/index.js";
import type { CostTracker } from "../cost/tracker.js";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface ChannelServiceDeps {
  channelStore: ChannelStore;
  taskStore: TaskStore;
  agentsDir: string;
  modelConfig: ModelConfig;
  llmSettings: LLMSettings;
  handoffTracker: HandoffTracker;
  costTracker?: CostTracker;
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/** Build a prompt string from recent channel messages for SDK query. */
function buildPromptFromMessages(
  messages: Message[],
  agentName: string,
): string {
  if (messages.length === 0) return "(空对话)";

  return messages
    .map((m) => {
      const role = m.author.type === "agent"
        ? `[${m.author.displayName ?? m.author.name}]`
        : `[用户]`;
      return `${role}: ${m.content}`;
    })
    .join("\n\n");
}

/** Get tools by agent type with task mode override. */
function getToolsByAgentName(agentName: string, isTask: boolean): string[] {
  // Agent-specific tool configurations
  const toolMap: Record<string, string[]> = {
    'architect': ["Read", "Glob", "Grep"],
    'programmer': ["Read", "Edit", "Write", "Bash", "Glob", "Grep"],
    'reviewer': ["Read", "Glob", "Grep"],
  };

  const agentTools = toolMap[agentName];

  // For unknown agents in task mode, grant full tools; otherwise read-only
  if (!agentTools) {
    return isTask
      ? ["Read", "Edit", "Write", "Bash", "Glob", "Grep"]
      : ["Read", "Glob", "Grep"];
  }

  return agentTools;
}

// ---------------------------------------------------------------------------
// ChannelService
// ---------------------------------------------------------------------------

export class ChannelService {
  private taskPlanner: TaskPlanner | null = null;
  private taskOrchestrator: TaskOrchestrator | null = null;
  /** Session-level todo stores per channel */
  private todoStores = new Map<string, TodoStore>();

  constructor(private readonly deps: ChannelServiceDeps) {}

  /** Get or create a TodoStore for a channel */
  private getTodoStore(channelId: string): TodoStore {
    let store = this.todoStores.get(channelId);
    if (!store) {
      store = new TodoStore();
      this.todoStores.set(channelId, store);
    }
    return store;
  }

  setOrchestration(planner: TaskPlanner, orchestrator: TaskOrchestrator): void {
    this.taskPlanner = planner;
    this.taskOrchestrator = orchestrator;
    orchestrator.onTaskReady((channelId, task) => this.triggerTaskAgent(channelId, task));
  }

  async handleMessage(
    channelId: string,
    content: string,
    threadId?: string,
    asTask?: boolean,
  ): Promise<Message> {
    const channel = await this.deps.channelStore.get(channelId);
    if (!channel) throw new Error(`Channel ${channelId} not found`);

    const allAgents = await loadAllAgents(this.deps.agentsDir);
    const agentMappings: AgentNameMapping[] = [...allAgents.values()].map((a) => ({
      dirName: a.dirName,
      displayName: a.config.displayName ?? a.config.name,
    }));
    const mentions = parseMentions(content, agentMappings);

    const message = await this.deps.channelStore.addMessage(channelId, {
      author: { type: "user", name: "user" },
      content,
      mentions,
      threadId,
    });
    broadcast({ type: "channel_message", channelId, message });

    // --- Task orchestration ---
    if (!threadId && this.taskPlanner && this.taskOrchestrator) {
      const mentionedAgents: MentionedAgent[] = agentMappings.filter((a) =>
        mentions.includes(a.dirName),
      );
      const planResult = await this.taskPlanner.plan(
        channelId, content, mentions, asTask ?? false, mentionedAgents, agentMappings,
      );
      if (planResult && planResult.tasks.length > 0) {
        const taskList = planResult.tasks
          .map((t, i) => `${i + 1}. **${t.title}** → ${t.assignee ?? "未分配"}`)
          .join("\n");
        const sysMsg = await this.deps.channelStore.addMessage(channelId, {
          author: { type: "system", name: "system" },
          content: `已创建 ${planResult.tasks.length} 个任务：\n${taskList}`,
          mentions: [],
          messageType: "system",
        });
        broadcast({ type: "channel_message", channelId, message: sysMsg });
        for (const task of planResult.tasks) {
          broadcast({ type: "task_update", channelId, task });
        }
        await this.taskOrchestrator.startReadyTasks(channelId);
        return message;
      }
    }

    // --- Normal dispatch ---
    const agentMembers = channel.members.filter((m) => m !== "user");
    const memberStatuses = agentMembers.map((name) => ({ name, status: "idle" as const }));
    const dispatch = dispatchMessage({ content, mentions, threadAgent: undefined, members: memberStatuses });

    const targets = channel.type === "dm" && channel.dmAgent
      ? [channel.dmAgent]
      : dispatch.targets;

    if (targets.length > 0) {
      for (const target of targets) {
        this.executeAgentCore(channelId, target, {}).catch((err) => {
          console.error(`[channel-service] Agent ${target} reply failed:`, err);
        });
      }
    } else if (dispatch.rule === "infer") {
      console.log(`[channel-service] Channel ${channelId}: rule=infer, no LLM router yet`);
    }

    return message;
  }

  async handleThreadReply(
    channelId: string,
    threadId: string,
    content: string,
  ): Promise<Message> {
    const channel = await this.deps.channelStore.get(channelId);
    if (!channel) throw new Error(`Channel ${channelId} not found`);

    const allAgents = await loadAllAgents(this.deps.agentsDir);
    const agentMappings: AgentNameMapping[] = [...allAgents.values()].map((a) => ({
      dirName: a.dirName,
      displayName: a.config.displayName ?? a.config.name,
    }));
    let mentions = parseMentions(content, agentMappings);

    // If no mention, auto-mention the last agent who replied in thread
    let finalContent = content;
    if (mentions.length === 0) {
      const threadMsgs = await this.deps.channelStore.getThreadMessages(channelId, threadId);
      const lastAgentMsg = [...threadMsgs].reverse().find((m) => m.author.type === "agent");
      if (lastAgentMsg) {
        const agentMapping = agentMappings.find((a) => a.dirName === lastAgentMsg.author.name);
        const displayName = agentMapping?.displayName ?? lastAgentMsg.author.name;
        finalContent = `@${displayName} ${content}`;
        mentions = [lastAgentMsg.author.name];
      }
    }

    const message = await this.deps.channelStore.addMessage(channelId, {
      author: { type: "user", name: "user" },
      content: finalContent,
      mentions,
      threadId,
    });
    broadcast({ type: "channel_message", channelId, message });

    // Determine which agents to trigger
    const memberSet = new Set(channel.members);
    const targets = mentions.filter((m) => memberSet.has(m));

    // Trigger all target agents
    for (const target of targets) {
      console.log(`[channel-service] Thread reply triggering agent: ${target}`);
      this.executeAgentCore(channelId, target, { threadId }).catch((err) => {
        console.error(`[channel-service] Thread reply from ${target} failed:`, err);
      });
    }

    return message;
  }

  // ---------------------------------------------------------------------------
  // Private: core agent execution via Claude Agent SDK
  // ---------------------------------------------------------------------------

  private static readonly MAX_CHAIN_DEPTH = 3;

  private async executeAgentCore(
    channelId: string,
    agentName: string,
    opts: { threadId?: string; task?: Task; chainDepth?: number },
  ): Promise<string | null> {
    const agent = await loadAgent(this.deps.agentsDir, agentName);
    const modelTier = agent.config.model;
    const modelId = resolveModel(modelTier, this.deps.modelConfig);

    // Build skills index block (token-efficient, cached per request)
    const skillsBlock = await buildSkillsPromptBlock();

    // Get todo state for this channel
    const todoStore = this.getTodoStore(channelId);
    const todoBlock = todoStore.formatForInjection();

    // Load memory: agent-specific MEMORY.md + global USER.md
    const globalUserPath = join(getMemoryDir(), "USER.md");
    const memoryStore = new MemoryStore(agent.memoryDir, { globalUserPath });
    await memoryStore.load();

    // Build system prompt
    const promptCtx: PromptContext = {
      skillsBlock,
      memoryBlock: memoryStore.getSystemPromptBlock("memory") ?? undefined,
      userProfileBlock: memoryStore.getSystemPromptBlock("user") ?? undefined,
    };
    if (todoBlock) {
      promptCtx.todoBlock = todoBlock;
    }
    if (opts.task) {
      promptCtx.taskTitle = opts.task.title;
      promptCtx.taskDescription = opts.task.description;
      promptCtx.acceptanceCriteria = opts.task.acceptanceCriteria;
    }
    const systemPrompt = buildSystemPrompt(agent, promptCtx);

    // Fetch recent messages
    let recentMessages = opts.threadId
      ? await this.deps.channelStore.getThreadMessages(channelId, opts.threadId)
      : await this.deps.channelStore.getMainMessages(channelId, { limit: 100 });

    // Check if context compression is needed
    const systemPromptTokens = estimateTokens(systemPrompt);
    const messagesTokens = estimateMessagesTokens(recentMessages);
    const contextLimit = getModelContextLimit(modelId);
    const usageRatio = (systemPromptTokens + messagesTokens) / contextLimit;

    if (usageRatio >= COMPRESSION_THRESHOLD && recentMessages.length > PROTECT_LAST_N) {
      console.log(
        `[channel-service] Context compression needed: ${Math.round(usageRatio * 100)}% of limit`,
      );
      // Simple compression: keep last N messages, summarize the rest into a header
      const toCompress = recentMessages.slice(0, -PROTECT_LAST_N);
      const toKeep = recentMessages.slice(-PROTECT_LAST_N);

      // Build a simple summary (without LLM call to avoid recursion)
      const summaryParts = [
        `[对话历史摘要 - ${toCompress.length} 条消息已压缩]`,
        `参与者: ${[...new Set(toCompress.map((m) => m.author.displayName ?? m.author.name))].join(", ")}`,
        `时间范围: ${toCompress[0]?.createdAt.slice(0, 10)} ~ ${toCompress[toCompress.length - 1]?.createdAt.slice(0, 10)}`,
      ];

      // Extract key topics from compressed messages (simple keyword extraction)
      const allContent = toCompress.map((m) => m.content).join(" ");
      if (allContent.length > 200) {
        summaryParts.push(`主要内容: ${allContent.slice(0, 200)}...`);
      }

      const summaryMessage: Message = {
        id: `summary-${Date.now()}`,
        channelId,
        author: { type: "system", name: "system" },
        content: summaryParts.join("\n"),
        messageType: "summary",
        mentions: [],
        createdAt: new Date().toISOString(),
      };

      recentMessages = [summaryMessage, ...toKeep];
      console.log(
        `[channel-service] Compressed ${toCompress.length + toKeep.length} → ${recentMessages.length} messages`,
      );
    }

    // Build prompt string
    let prompt = buildPromptFromMessages(recentMessages, agentName);

    // On the final round, inject conclusion directive
    const depth = opts.chainDepth ?? 0;
    if (depth >= ChannelService.MAX_CHAIN_DEPTH - 1) {
      prompt += "\n\n[系统提示：这是本轮讨论的最后一轮，请总结讨论要点，给出明确结论和下一步行动建议。不要再 @其他人继续讨论。]";
    }

    console.log(`[channel-service] SDK query for ${agentName}, model=${modelId}`);
    broadcast({ type: "agent_status", agentName, status: "busy" });

    try {
      // Use tools from agent config, fallback to getToolsByAgentName
      const tools = agent.config.tools ?? getToolsByAgentName(agentName, !!opts.task);

      const result = await runAgentQuery({
        prompt,
        agentName,
        systemPrompt,
        model: modelId,
        maxTurns: opts.task ? 30 : 5,
        tools,
      });

      // Record cost if usage data is available
      if (result.usage && this.deps.costTracker) {
        const today = new Date().toISOString().slice(0, 10);
        await this.deps.costTracker.record({
          date: today,
          model: result.usage.model,
          provider: "anthropic",
          inputTokens: result.usage.inputTokens,
          outputTokens: result.usage.outputTokens,
          cost: result.usage.totalCostUsd,
          source: `agent:${agentName}`,
        });
        console.log(`[channel-service] Recorded cost: $${result.usage.totalCostUsd.toFixed(6)} for ${agentName}`);
      }

      const textContent = result.text;
      if (!textContent.trim()) {
        console.log(`[channel-service] Agent ${agentName} returned empty response`);
        return null;
      }

      // Save agent reply
      const allAgents = await loadAllAgents(this.deps.agentsDir);
      const agentMappings: AgentNameMapping[] = [...allAgents.values()].map((a) => ({
        dirName: a.dirName,
        displayName: a.config.displayName ?? a.config.name,
      }));
      const replyMentions = parseMentions(textContent, agentMappings);

      const reply = await this.deps.channelStore.addMessage(channelId, {
        author: {
          type: "agent",
          name: agentName,
          displayName: agent.config.displayName ?? agent.config.name,
          description: agent.config.description,
        },
        content: textContent,
        mentions: replyMentions,
        threadId: opts.threadId,
        metadata: opts.task ? { taskId: opts.task.id } : undefined,
      });

      broadcast({ type: "channel_message", channelId, message: reply });
      console.log(`[channel-service] Agent ${agentName} replied (${textContent.length} chars)`);

      // Trigger @mentioned agents in reply (with depth limit)
      const depth = opts.chainDepth ?? 0;
      if (replyMentions.length > 0 && depth < ChannelService.MAX_CHAIN_DEPTH) {
        const channel = await this.deps.channelStore.get(channelId);
        const memberSet = new Set(channel?.members ?? []);
        const mentionedAgents = replyMentions.filter(
          (m) => m !== agentName && memberSet.has(m),
        );
        for (const target of mentionedAgents) {
          console.log(`[channel-service] Agent ${agentName} @mentioned ${target}, triggering reply (depth ${depth + 1}/${ChannelService.MAX_CHAIN_DEPTH})`);
          this.executeAgentCore(channelId, target, { threadId: opts.threadId, chainDepth: depth + 1 }).catch((err) => {
            console.error(`[channel-service] Triggered agent ${target} reply failed:`, err);
          });
        }
      } else if (replyMentions.length > 0) {
        console.log(`[channel-service] Agent ${agentName} @mentioned others but chain depth ${depth} reached limit, stopping`);
      }

      return textContent;
    } finally {
      broadcast({ type: "agent_status", agentName, status: "idle" });
    }
  }

  // ---------------------------------------------------------------------------
  // Private: trigger agent for a task
  // ---------------------------------------------------------------------------

  private async triggerTaskAgent(channelId: string, task: Task): Promise<void> {
    if (!task.assignee) return;

    const allAgents = await loadAllAgents(this.deps.agentsDir);
    const agent = allAgents.get(task.assignee);
    const displayName = agent?.config.displayName ?? agent?.config.name ?? task.assignee;

    const sysMsg = await this.deps.channelStore.addMessage(channelId, {
      author: { type: "system", name: "system" },
      content: `@${displayName} 请开始任务：**${task.title}**`,
      mentions: [task.assignee],
      messageType: "system",
    });
    broadcast({ type: "channel_message", channelId, message: sysMsg });

    await this.executeAgentCore(channelId, task.assignee, { task });

    if (this.taskOrchestrator) {
      await this.taskOrchestrator.completeTask(channelId, task.id);
    }
  }
}
