import Anthropic from "@anthropic-ai/sdk";
import type { Message, Task } from "@nexora/shared";
import type { ChannelStore } from "../storage/channel.js";
import type { TaskStore } from "../storage/task.js";
import type { ModelConfig, LLMSettings, PromptContext } from "./agentRunner.js";
import { buildSystemPrompt, resolveModel } from "./agentRunner.js";
import { runWithTools } from "./agentTools.js";
import type { HandoffTracker } from "./handoff.js";
import { parseMentions, type AgentNameMapping } from "./mentionParser.js";
import { dispatchMessage } from "./dispatcher.js";
import { broadcast } from "../routes/ws.js";
import { loadAgent, loadAllAgents } from "../agent/loader.js";
import { TaskPlanner, type MentionedAgent } from "./taskPlanner.js";
import { TaskOrchestrator } from "./taskOrchestrator.js";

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
}

// ---------------------------------------------------------------------------
// ChannelService
// ---------------------------------------------------------------------------

export class ChannelService {
  private taskPlanner: TaskPlanner | null = null;
  private taskOrchestrator: TaskOrchestrator | null = null;

  constructor(private readonly deps: ChannelServiceDeps) {}

  /**
   * 注入编排组件（由 bootstrap 调用）。
   */
  setOrchestration(planner: TaskPlanner, orchestrator: TaskOrchestrator): void {
    this.taskPlanner = planner;
    this.taskOrchestrator = orchestrator;

    // 注册回调：当任务就绪时触发 agent
    orchestrator.onTaskReady((channelId, task) => this.triggerTaskAgent(channelId, task));
  }

  /**
   * Handle an incoming user message in the main channel timeline.
   * Persists the message, broadcasts via WS, and dispatches to agent(s).
   */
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
      displayName: a.config.name,
    }));
    const mentions = parseMentions(content, agentMappings);

    // Persist user message
    const message = await this.deps.channelStore.addMessage(channelId, {
      author: { type: "user", name: "user" },
      content,
      mentions,
      threadId,
    });

    // Broadcast to WS clients
    broadcast({ type: "channel_message", channelId, message });

    // --- Task orchestration: only for main timeline messages ---
    if (!threadId && this.taskPlanner && this.taskOrchestrator) {
      const mentionedAgents: MentionedAgent[] = agentMappings.filter((a) =>
        mentions.includes(a.dirName),
      );

      const planResult = await this.taskPlanner.plan(
        channelId,
        content,
        mentions,
        asTask ?? false,
        mentionedAgents,
      );

      if (planResult && planResult.tasks.length > 0) {
        // 发系统消息通知任务链创建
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

        // 广播 task 创建事件
        for (const task of planResult.tasks) {
          broadcast({ type: "task_update", channelId, task });
        }

        // 启动就绪任务
        await this.taskOrchestrator.startReadyTasks(channelId);
        return message;
      }
    }

    // --- Normal dispatch (no task orchestration) ---
    const agentMembers = channel.members.filter((m) => m !== "user");
    const memberStatuses = agentMembers.map((name) => ({ name, status: "idle" as const }));
    const dispatch = dispatchMessage({ content, mentions, threadAgent: undefined, members: memberStatuses });

    // For DM channels, always target the dm agent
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

  /**
   * Handle a reply in an existing thread.
   * Routes directly to the thread's originating agent.
   */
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
      displayName: a.config.name,
    }));
    const mentions = parseMentions(content, agentMappings);

    // Persist user reply in thread
    const message = await this.deps.channelStore.addMessage(channelId, {
      author: { type: "user", name: "user" },
      content,
      mentions,
      threadId,
    });

    broadcast({ type: "channel_message", channelId, message });

    // Find which agent owns this thread
    const threadMsgs = await this.deps.channelStore.getThreadMessages(channelId, threadId);
    const agentMsg = threadMsgs.find((m) => m.author.type === "agent");
    const target = agentMsg?.author.name;

    if (target) {
      this.executeAgentCore(channelId, target, { threadId }).catch((err) => {
        console.error(`[channel-service] Thread reply from ${target} failed:`, err);
      });
    }

    return message;
  }

  // ---------------------------------------------------------------------------
  // Private: core agent execution (shared by normal dispatch + task trigger)
  // ---------------------------------------------------------------------------

  private async executeAgentCore(
    channelId: string,
    agentName: string,
    opts: { threadId?: string; task?: Task },
  ): Promise<string | null> {
    const agent = await loadAgent(this.deps.agentsDir, agentName);
    const modelTier = agent.config.model;
    const modelId = resolveModel(modelTier, this.deps.modelConfig);

    const tierSettings = this.deps.llmSettings[modelTier]
      ?? this.deps.llmSettings.cheap
      ?? this.deps.llmSettings.expensive;

    if (!tierSettings) {
      console.log(`[channel-service] No LLM config for agent ${agentName} (${modelTier}), skipping`);
      return null;
    }

    // Build system prompt with task context if available
    const promptCtx: PromptContext = {};
    if (opts.task) {
      promptCtx.taskTitle = opts.task.title;
      promptCtx.taskDescription = opts.task.description;
      promptCtx.acceptanceCriteria = opts.task.acceptanceCriteria;
    }
    const systemPrompt = buildSystemPrompt(agent, promptCtx);

    // Fetch recent messages for context
    const recentMessages = opts.threadId
      ? await this.deps.channelStore.getThreadMessages(channelId, opts.threadId)
      : await this.deps.channelStore.getMainMessages(channelId, { limit: 50 });

    // Map to Anthropic format with agent isolation
    const chatMessages: Anthropic.MessageParam[] = recentMessages.map((m) => {
      if (m.author.type === "agent" && m.author.name === agentName) {
        return { role: "assistant" as const, content: m.content };
      }
      const prefix = m.author.type === "agent" ? `[${m.author.name}]: ` : "";
      return { role: "user" as const, content: `${prefix}${m.content}` };
    });

    if (chatMessages.length === 0 || chatMessages[0].role !== "user") {
      chatMessages.unshift({ role: "user", content: "(conversation start)" });
    }

    // Merge consecutive same-role messages
    const merged: Anthropic.MessageParam[] = [];
    for (const msg of chatMessages) {
      if (merged.length > 0 && merged[merged.length - 1].role === msg.role) {
        const prev = merged[merged.length - 1];
        prev.content = `${prev.content}\n${msg.content}`;
      } else {
        merged.push({ ...msg });
      }
    }

    if (merged.length > 0 && merged[merged.length - 1].role !== "user") {
      merged.push({ role: "user", content: "(请回复)" });
    }

    console.log(`[channel-service] Calling ${modelId} for agent ${agentName} (${merged.length} msgs)`);

    broadcast({ type: "agent_status", agentName, status: "busy" });

    try {
      const client = new Anthropic({
        apiKey: tierSettings.apiKey,
        baseURL: tierSettings.baseUrl,
      });

      const textContent = await runWithTools({
        client,
        model: modelId,
        system: systemPrompt,
        messages: merged,
        maxRounds: 10,
        maxTokens: 2048,
        timeoutMs: 120_000,
      });

      if (!textContent.trim()) {
        console.log(`[channel-service] Agent ${agentName} returned empty response`);
        return null;
      }

      // Save agent reply
      const allAgents = await loadAllAgents(this.deps.agentsDir);
      const agentMappings: AgentNameMapping[] = [...allAgents.values()].map((a) => ({
        dirName: a.dirName,
        displayName: a.config.name,
      }));
      const replyMentions = parseMentions(textContent, agentMappings);

      const reply = await this.deps.channelStore.addMessage(channelId, {
        author: {
          type: "agent",
          name: agentName,
          displayName: agent.config.name,
          description: agent.config.description,
        },
        content: textContent,
        mentions: replyMentions,
        threadId: opts.threadId,
        metadata: opts.task ? { taskId: opts.task.id } : undefined,
      });

      broadcast({ type: "channel_message", channelId, message: reply });
      console.log(`[channel-service] Agent ${agentName} replied (${textContent.length} chars)`);

      // If agent @mentioned other agents (and no task orchestration), trigger them
      if (!opts.task && replyMentions.length > 0) {
        const channel = await this.deps.channelStore.get(channelId);
        const memberSet = new Set(channel?.members ?? []);
        const mentionedAgents = replyMentions.filter(
          (m) => m !== agentName && memberSet.has(m),
        );
        for (const target of mentionedAgents) {
          console.log(`[channel-service] Agent ${agentName} @mentioned ${target}, triggering reply`);
          this.executeAgentCore(channelId, target, { threadId: opts.threadId }).catch((err) => {
            console.error(`[channel-service] Triggered agent ${target} reply failed:`, err);
          });
        }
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

    // 发系统消息到主时间线
    const allAgents = await loadAllAgents(this.deps.agentsDir);
    const agent = allAgents.get(task.assignee);
    const displayName = agent?.config.name ?? task.assignee;

    const sysMsg = await this.deps.channelStore.addMessage(channelId, {
      author: { type: "system", name: "system" },
      content: `@${displayName} 请开始任务：**${task.title}**`,
      mentions: [task.assignee],
      messageType: "system",
    });
    broadcast({ type: "channel_message", channelId, message: sysMsg });

    // 执行 agent
    await this.executeAgentCore(channelId, task.assignee, { task });

    // Agent 完成后标记任务 done 并推进后续
    if (this.taskOrchestrator) {
      await this.taskOrchestrator.completeTask(channelId, task.id);
    }
  }
}
