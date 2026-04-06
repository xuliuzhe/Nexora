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

  constructor(private readonly deps: ChannelServiceDeps) {}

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
      displayName: a.config.name,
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
      displayName: a.config.name,
    }));
    const mentions = parseMentions(content, agentMappings);

    const message = await this.deps.channelStore.addMessage(channelId, {
      author: { type: "user", name: "user" },
      content,
      mentions,
      threadId,
    });
    broadcast({ type: "channel_message", channelId, message });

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

    // Build system prompt
    const promptCtx: PromptContext = {};
    if (opts.task) {
      promptCtx.taskTitle = opts.task.title;
      promptCtx.taskDescription = opts.task.description;
      promptCtx.acceptanceCriteria = opts.task.acceptanceCriteria;
    }
    const systemPrompt = buildSystemPrompt(agent, promptCtx);

    // Fetch recent messages and build prompt string
    const recentMessages = opts.threadId
      ? await this.deps.channelStore.getThreadMessages(channelId, opts.threadId)
      : await this.deps.channelStore.getMainMessages(channelId, { limit: 50 });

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

      const textContent = result.text;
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
    const displayName = agent?.config.name ?? task.assignee;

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
