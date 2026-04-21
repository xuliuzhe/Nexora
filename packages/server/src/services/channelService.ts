import type { Message, Task, SystemSettings } from "@nexora/shared";
import type { ChannelStore } from "../storage/channel.js";
import type { TaskStore } from "../storage/task.js";
import type { ModelConfig, LLMSettings, PromptContext } from "./agentRunner.js";
import { buildSystemPrompt, resolveModel } from "./agentRunner.js";
import { runAgentQuery } from "./sdkAgent.js";
import type { HandoffTracker } from "./handoff.js";
import { parseMentions, type AgentNameMapping } from "./mentionParser.js";
import { dispatchMessage, inferTarget } from "./dispatcher.js";
import { broadcast } from "../routes/ws.js";
import { loadAgent, loadAllAgents } from "../agent/loader.js";
import { TaskPlanner, type MentionedAgent } from "./taskPlanner.js";
import { TaskOrchestrator } from "./taskOrchestrator.js";
import { buildSkillsPromptBlock } from "../skills/tools.js";
import { TodoStore } from "../planning/index.js";
import type { ReflectionService } from "./reflection/index.js";
import { MemoryStore } from "../memory/index.js";
import { getMemoryDir } from "../storage/paths.js";
import { join } from "node:path";
import { readFile } from "node:fs/promises";
import {
  estimateTokens,
  estimateMessagesTokens,
  getModelContextLimit,
  COMPRESSION_THRESHOLD,
  PROTECT_LAST_N,
} from "../context/index.js";
import type { CostTracker } from "../cost/tracker.js";
import {
  buildMembersBlock,
  parseDelegations,
  stripDelegationDirectives,
  findAgentByDisplayName,
  type ChannelMember,
  MAX_DELEGATE_DEPTH,
} from "./delegateTool.js";
import { sendFeishuMessage, formatAgentMessage } from "../feishu/index.js";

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
  reflectionService?: ReflectionService;
  systemSettings: SystemSettings;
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

/**
 * Load project documentation from projectDir.
 * Tries PROJECT.md first, then CLAUDE.md.
 * Returns formatted block for system prompt, or undefined if not found.
 */
async function loadProjectDoc(projectDir: string): Promise<string | undefined> {
  const candidates = [
    join(projectDir, "PROJECT.md"),
    join(projectDir, "CLAUDE.md"),
  ];

  for (const path of candidates) {
    try {
      const content = await readFile(path, "utf-8");
      const filename = path.split("/").pop();
      return `## Project Context\nFile: ${path}\n\n${content.trim()}`;
    } catch {
      // File not found, try next
    }
  }

  return undefined;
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

  /** Maximum delegation depth for @mention chains (legacy mode) */
  private static readonly MAX_CHAIN_DEPTH = 3;

  /** Maximum delegation depth for delegate tool */
  private static readonly MAX_DELEGATE_DEPTH = MAX_DELEGATE_DEPTH;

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
      // 只允许频道成员被隐式引用，防止非成员 Agent 被拉入任务
      const memberAgentMappings = agentMappings.filter((a) =>
        channel.members.includes(a.dirName),
      );
      const planResult = await this.taskPlanner.plan(
        channelId, content, mentions, asTask ?? false, mentionedAgents, memberAgentMappings,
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
    const memberStatuses = agentMembers.map((name) => ({
      name,
      status: "idle" as const,
      description: allAgents.get(name)?.config.description,
    }));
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
      const inferEnabled = this.deps.systemSettings.features.inferRouting;
      const cheapSettings = this.deps.llmSettings.cheap;
      ;(async () => {
        let target: string | null = null;
        if (inferEnabled && cheapSettings) {
          try {
            target = await inferTarget(content, memberStatuses, cheapSettings);
            if (target) {
              console.log(`[channel-service] LLM infer routed to ${target}`);
            }
          } catch (err) {
            console.error(`[channel-service] LLM routing failed, falling back:`, err);
          }
        } else if (!inferEnabled) {
          console.log(`[channel-service] Infer routing disabled, using fallback`);
        }
        // Fallback: first member
        target = target ?? memberStatuses[0]?.name ?? null;
        if (target) {
          this.executeAgentCore(channelId, target, {}).catch((err) => {
            console.error(`[channel-service] Agent ${target} reply failed:`, err);
          });
        }
      })();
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

  private async executeAgentCore(
    channelId: string,
    agentName: string,
    opts: {
      threadId?: string;
      task?: Task;
      chainDepth?: number;
      delegateDepth?: number;      // Delegation depth for delegate tool
      delegatedBy?: string;        // Who delegated this task
      delegateTask?: string;       // Task description from delegation
    },
  ): Promise<string | null> {
    const channel = await this.deps.channelStore.get(channelId);
    if (!channel) throw new Error(`Channel ${channelId} not found`);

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

    // Build channel members list for delegation
    const allAgents = await loadAllAgents(this.deps.agentsDir);
    const channelMembers: ChannelMember[] = [];
    for (const memberName of channel.members) {
      if (memberName === "user") continue;
      const memberAgent = allAgents.get(memberName);
      if (memberAgent) {
        channelMembers.push({
          name: memberName,
          displayName: memberAgent.config.displayName ?? memberAgent.config.name,
          description: memberAgent.config.description,
        });
      }
    }
    const membersBlock = buildMembersBlock(channelMembers, agentName);

    // Load project documentation if projectDir is set
    let projectDocBlock: string | undefined;
    if (channel.projectDir) {
      projectDocBlock = await loadProjectDoc(channel.projectDir);
      if (projectDocBlock) {
        console.log(`[channel-service] Loaded project doc from ${channel.projectDir}`);
      }
    }

    // Build system prompt
    const promptCtx: PromptContext = {
      skillsBlock,
      memoryBlock: memoryStore.getSystemPromptBlock("memory") ?? undefined,
      userProfileBlock: memoryStore.getSystemPromptBlock("user") ?? undefined,
      membersBlock: membersBlock || undefined,
      delegateDepth: opts.delegateDepth,
      projectDocBlock,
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

    // If this is a delegated task, prepend the task description
    if (opts.delegatedBy && opts.delegateTask) {
      prompt = `[委托任务 - 来自 ${opts.delegatedBy}]\n${opts.delegateTask}\n\n---\n\n${prompt}`;
    }

    const chainDepth = opts.chainDepth ?? 0;
    const delegateDepth = opts.delegateDepth ?? 0;
    if (delegateDepth >= ChannelService.MAX_DELEGATE_DEPTH) {
      prompt += "\n\n[系统提示：已达到最大委托深度，请直接完成当前任务并返回结果，不要再委托给他人。]";
    }

    console.log(`[channel-service] SDK query for ${agentName}, model=${modelId}, delegateDepth=${delegateDepth}${channel.projectDir ? `, projectDir=${channel.projectDir}` : ''}`);

    // Create placeholder message for streaming
    const placeholderMsg = await this.deps.channelStore.addMessage(channelId, {
      author: {
        type: "agent",
        name: agentName,
        displayName: agent.config.displayName ?? agent.config.name,
        description: agent.config.description,
      },
      content: "",
      mentions: [],
      threadId: opts.threadId,
      metadata: {
        streaming: true,
        ...(opts.task ? { taskId: opts.task.id } : {}),
        ...(opts.delegatedBy ? { delegatedBy: opts.delegatedBy, delegateDepth } : {}),
      },
    });

    // Broadcast message_start event
    broadcast({
      type: "message_start",
      channelId,
      messageId: placeholderMsg.id,
      author: placeholderMsg.author,
      threadId: opts.threadId,
    });
    broadcast({ type: "agent_status", agentName, status: "busy" });

    try {
      // Use tools from agent config, fallback to getToolsByAgentName
      const tools = agent.config.tools ?? getToolsByAgentName(agentName, !!opts.task);

      const result = await runAgentQuery({
        prompt,
        agentName,
        systemPrompt,
        model: modelId,
        maxTurns: opts.task ? 30 : (opts.delegatedBy ? 20 : 5),
        tools,
        cwd: channel.projectDir,
        stream: {
          onDelta: (delta) => {
            broadcast({
              type: "message_delta",
              channelId,
              messageId: placeholderMsg.id,
              delta,
            });
          },
        },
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

      // Trigger reflection (async, non-blocking)
      if (this.deps.reflectionService && result.text.trim()) {
        this.deps.reflectionService.trigger({
          agentName,
          agentConfig: agent.config,
          memoryDir: agent.memoryDir,
          messages: recentMessages,
          responseText: result.text,
          isTask: !!opts.task,
          isDelegation: !!opts.delegatedBy,
          channelId,
          projectDir: channel.projectDir,
        });
      }

      let textContent = result.text;
      if (!textContent.trim()) {
        console.log(`[channel-service] Agent ${agentName} returned empty response`);
        // Update placeholder with empty indicator
        await this.deps.channelStore.updateMessage(channelId, placeholderMsg.id, {
          content: "(无回复)",
          metadata: { streaming: false },
        });
        broadcast({
          type: "message_complete",
          channelId,
          messageId: placeholderMsg.id,
          content: "(无回复)",
        });
        return null;
      }

      // ---------------------------------------------------------------------------
      // Parse and execute delegations from agent response
      // ---------------------------------------------------------------------------
      const delegations = parseDelegations(textContent);
      if (delegations.length > 0 && delegateDepth < ChannelService.MAX_DELEGATE_DEPTH) {
        console.log(`[channel-service] Found ${delegations.length} delegation(s) in ${agentName}'s response`);

        // Strip delegation directives from visible text
        const cleanedText = stripDelegationDirectives(textContent);

        // Update placeholder with cleaned text before executing delegations
        if (cleanedText.trim()) {
          await this.deps.channelStore.updateMessage(channelId, placeholderMsg.id, {
            content: cleanedText,
          });
          broadcast({
            type: "message_complete",
            channelId,
            messageId: placeholderMsg.id,
            content: cleanedText,
          });
          textContent = cleanedText;
        }

        // Execute each delegation
        for (const delegation of delegations) {
          const targetMember = findAgentByDisplayName(delegation.targetAgent, channelMembers);
          if (!targetMember) {
            console.log(`[channel-service] Delegation target "${delegation.targetAgent}" not found`);
            continue;
          }

          console.log(`[channel-service] Executing delegation: ${agentName} → ${targetMember.name}`);
          await this.executeDelegation(
            channelId,
            targetMember.name,
            delegation.task,
            agentName,
            delegateDepth,
          );
        }

        // If no cleaned text, just mark as complete with delegation indicator
        if (!cleanedText.trim()) {
          await this.deps.channelStore.updateMessage(channelId, placeholderMsg.id, {
            content: "(已委托)",
            metadata: { streaming: false },
          });
          broadcast({
            type: "message_complete",
            channelId,
            messageId: placeholderMsg.id,
            content: "(已委托)",
          });
        }
      } else {
        // No delegations - update placeholder with final content
        const agentMappings: AgentNameMapping[] = [...allAgents.values()].map((a) => ({
          dirName: a.dirName,
          displayName: a.config.displayName ?? a.config.name,
        }));
        const replyMentions = parseMentions(textContent, agentMappings);

        await this.deps.channelStore.updateMessage(channelId, placeholderMsg.id, {
          content: textContent,
          mentions: replyMentions,
          metadata: { streaming: false },
        });
        broadcast({
          type: "message_complete",
          channelId,
          messageId: placeholderMsg.id,
          content: textContent,
        });

        // Trigger @mentioned agents in reply (with depth limit) - legacy behavior
        if (replyMentions.length > 0 && chainDepth < ChannelService.MAX_CHAIN_DEPTH && !opts.delegatedBy) {
          const memberSet = new Set(channel?.members ?? []);
          const mentionedAgents = replyMentions.filter(
            (m) => m !== agentName && memberSet.has(m),
          );
          for (const target of mentionedAgents) {
            console.log(`[channel-service] Agent ${agentName} @mentioned ${target}, triggering reply (depth ${chainDepth + 1}/${ChannelService.MAX_CHAIN_DEPTH})`);
            this.executeAgentCore(channelId, target, { threadId: opts.threadId, chainDepth: chainDepth + 1 }).catch((err) => {
              console.error(`[channel-service] Triggered agent ${target} reply failed:`, err);
            });
          }
        } else if (replyMentions.length > 0 && !opts.delegatedBy) {
          console.log(`[channel-service] Agent ${agentName} @mentioned others but chain depth ${chainDepth} reached limit, stopping`);
        }
      }

      console.log(`[channel-service] Agent ${agentName} replied (${textContent.length} chars)`);

      // Push to Feishu if configured
      if (channel.feishu) {
        const displayName = agent.config.displayName ?? agent.config.name;
        sendFeishuMessage({
          chatId: channel.feishu.chatId,
          content: formatAgentMessage(displayName, textContent),
        }).catch((err) => {
          console.error(`[channel-service] Feishu push failed:`, err);
        });
      }

      return textContent;
    } finally {
      broadcast({ type: "agent_status", agentName, status: "idle" });
    }
  }

  // ---------------------------------------------------------------------------
  // Public: Execute delegation (called by delegate tool)
  // ---------------------------------------------------------------------------

  async executeDelegation(
    channelId: string,
    targetAgent: string,
    task: string,
    delegatedBy: string,
    delegateDepth: number,
  ): Promise<string> {
    // Check depth limit
    if (delegateDepth >= ChannelService.MAX_DELEGATE_DEPTH) {
      return `错误：已达到最大委托深度 (${ChannelService.MAX_DELEGATE_DEPTH})，无法继续委托。请直接完成任务。`;
    }

    // Post delegation message to channel
    const allAgents = await loadAllAgents(this.deps.agentsDir);
    const targetAgentInfo = allAgents.get(targetAgent);
    const delegatorInfo = allAgents.get(delegatedBy);

    const delegatorName = delegatorInfo?.config.displayName ?? delegatorInfo?.config.name ?? delegatedBy;
    const targetName = targetAgentInfo?.config.displayName ?? targetAgentInfo?.config.name ?? targetAgent;

    const delegateMsg = await this.deps.channelStore.addMessage(channelId, {
      author: { type: "system", name: "system" },
      content: `→ **${delegatorName}** 委托 **${targetName}**：${task.slice(0, 100)}${task.length > 100 ? '...' : ''}`,
      messageType: "delegate",
      mentions: [targetAgent],
      metadata: {
        delegatedBy,
        delegateDepth,
        fullTask: task,
      },
    });
    broadcast({ type: "channel_message", channelId, message: delegateMsg });

    console.log(`[channel-service] Delegation: ${delegatedBy} → ${targetAgent} (depth ${delegateDepth + 1})`);

    // Execute the target agent with delegation context
    const result = await this.executeAgentCore(channelId, targetAgent, {
      delegateDepth: delegateDepth + 1,
      delegatedBy: delegatorName,
      delegateTask: task,
    });

    return result ?? "(无返回结果)";
  }

  // ---------------------------------------------------------------------------
  // Private: trigger agent for a task
  // ---------------------------------------------------------------------------

  private async triggerTaskAgent(channelId: string, task: Task): Promise<void> {
    if (!task.assignee) return;

    const channel = await this.deps.channelStore.get(channelId);
    if (!channel?.members.includes(task.assignee)) {
      console.warn(`[orchestrator] task assignee ${task.assignee} is not a member of channel ${channelId}, skipping`);
      return;
    }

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
