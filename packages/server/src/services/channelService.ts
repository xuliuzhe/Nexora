import Anthropic from "@anthropic-ai/sdk";
import type { Message } from "@nexora/shared";
import type { ChannelStore } from "../storage/channel.js";
import type { TaskStore } from "../storage/task.js";
import type { ModelConfig, LLMSettings } from "./agentRunner.js";
import { buildSystemPrompt, resolveModel } from "./agentRunner.js";
import type { HandoffTracker } from "./handoff.js";
import { parseMentions } from "./mentionParser.js";
import { dispatchMessage } from "./dispatcher.js";
import { broadcast } from "../routes/ws.js";
import { listAgents, loadAgent } from "../agent/loader.js";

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
  constructor(private readonly deps: ChannelServiceDeps) {}

  /**
   * Handle an incoming user message in the main channel timeline.
   * Persists the message, broadcasts via WS, and dispatches to agent(s).
   */
  async handleMessage(
    channelId: string,
    content: string,
    threadId?: string,
  ): Promise<Message> {
    const channel = await this.deps.channelStore.get(channelId);
    if (!channel) throw new Error(`Channel ${channelId} not found`);

    const agentNames = await listAgents(this.deps.agentsDir);
    const mentions = parseMentions(content, agentNames);

    // Persist user message
    const message = await this.deps.channelStore.addMessage(channelId, {
      author: { type: "user", name: "user" },
      content,
      mentions,
      threadId,
    });

    // Broadcast to WS clients
    broadcast({ type: "channel_message", channelId, message });

    // Determine dispatch target
    const agentMembers = channel.members.filter((m) => m !== "user");
    const memberStatuses = agentMembers.map((name) => ({ name, status: "idle" as const }));
    const dispatch = dispatchMessage({ content, mentions, threadAgent: undefined, members: memberStatuses });

    // For DM channels, always target the dm agent
    const target = channel.type === "dm" && channel.dmAgent
      ? channel.dmAgent
      : dispatch.target;

    if (target) {
      // Fire async — don't block the HTTP response
      // Main timeline: agent replies without threadId so they appear in the timeline
      this.executeAgentReply(channelId, target, undefined).catch((err) => {
        console.error(`[channel-service] Agent ${target} reply failed:`, err);
      });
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

    const agentNames = await listAgents(this.deps.agentsDir);
    const mentions = parseMentions(content, agentNames);

    // Persist user reply in thread
    const message = await this.deps.channelStore.addMessage(channelId, {
      author: { type: "user", name: "user" },
      content,
      mentions,
      threadId,
    });

    broadcast({ type: "channel_message", channelId, message });

    // Find which agent owns this thread by looking at existing thread messages
    const threadMsgs = await this.deps.channelStore.getThreadMessages(channelId, threadId);
    const agentMsg = threadMsgs.find((m) => m.author.type === "agent");
    const target = agentMsg?.author.name;

    if (target) {
      this.executeAgentReply(channelId, target, threadId).catch((err) => {
        console.error(`[channel-service] Thread reply from ${target} failed:`, err);
      });
    }

    return message;
  }

  // ---------------------------------------------------------------------------
  // Private: execute agent reply via Anthropic SDK
  // ---------------------------------------------------------------------------

  private async executeAgentReply(
    channelId: string,
    agentName: string,
    threadId: string | undefined,
  ): Promise<void> {
    const agent = await loadAgent(this.deps.agentsDir, agentName);
    const modelTier = agent.config.model;
    const modelId = resolveModel(modelTier, this.deps.modelConfig);

    // Resolve LLM settings: try tier, fallback to cheap, then expensive
    const tierSettings = this.deps.llmSettings[modelTier]
      ?? this.deps.llmSettings.cheap
      ?? this.deps.llmSettings.expensive;

    if (!tierSettings) {
      console.log(`[channel-service] No LLM config for agent ${agentName} (${modelTier}), skipping`);
      return;
    }

    // Build system prompt
    const systemPrompt = buildSystemPrompt(agent, {});

    // Fetch recent messages for context (last 20)
    const recentMessages = threadId
      ? await this.deps.channelStore.getThreadMessages(channelId, threadId)
      : await this.deps.channelStore.getMainMessages(channelId, { limit: 20 });
    const chatMessages: Anthropic.MessageParam[] = recentMessages.map((m) => ({
      role: m.author.type === "user" ? "user" as const : "assistant" as const,
      content: m.content,
    }));

    // Ensure conversation starts with a user message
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

    // Ensure last message is from user
    if (merged.length > 0 && merged[merged.length - 1].role !== "user") {
      merged.push({ role: "user", content: "(请回复)" });
    }

    console.log(`[channel-service] Calling ${modelId} for agent ${agentName} (${merged.length} msgs)`);

    // Call Anthropic API
    const client = new Anthropic({
      apiKey: tierSettings.apiKey,
      baseURL: tierSettings.baseUrl,
    });

    const response = await client.messages.create({
      model: modelId,
      max_tokens: 2048,
      system: systemPrompt,
      messages: merged,
    });

    // Extract text response
    const textContent = response.content
      .filter((block): block is Anthropic.TextBlock => block.type === "text")
      .map((block) => block.text)
      .join("\n");

    if (!textContent.trim()) {
      console.log(`[channel-service] Agent ${agentName} returned empty response`);
      return;
    }

    // Save agent reply
    const reply = await this.deps.channelStore.addMessage(channelId, {
      author: { type: "agent", name: agentName },
      content: textContent,
      threadId,
    });

    // Broadcast
    broadcast({ type: "channel_message", channelId, message: reply });

    console.log(
      `[channel-service] Agent ${agentName} replied (${textContent.length} chars)`,
    );
  }
}
